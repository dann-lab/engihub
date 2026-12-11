import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  collection,
  deleteDoc,
  doc,
  getDocs,
  onSnapshot,
  orderBy,
  query,
  setDoc,
  where,
} from 'firebase/firestore';
import { deleteObject, getDownloadURL, ref, uploadBytes } from 'firebase/storage';
import {
  BookOpen,
  ChevronLeft,
  ChevronRight,
  FileImage,
  FileText,
  FileUp,
  HelpCircle,
  Layers,
  Loader2,
  Lock,
  MessageSquare,
  Plus,
  RotateCw,
  Search,
  Send,
  Sparkles,
  Trash2,
  Zap,
} from 'lucide-react';
import { db, storage } from '../lib/firebase';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { postAi, streamAi } from '../lib/aiClient';
import { extractStudyFile, splitTextIntoChunks } from '../lib/fileExtractors';
import { recordStudyActivity } from '../lib/streakUtils';
import { RichMathContent } from '../components/ui/RichMathContent';
import { StudyNote } from '../types';

interface AiNoteResponse {
  extractedText: string;
  summary: string;
  sections: { heading: string; explanation: string }[];
  glossary: { term: string; definition: string }[];
  formulaSheet: { name: string; latex: string; units: string }[];
  likelyExamQuestions: string[];
  flashcards: { front: string; back: string }[];
}

type NoteTab = 'explain' | 'glossary' | 'exam' | 'flashcards' | 'ask';

const LOCAL_NOTES_CACHE = 'nigine_notes_cache_v1';

export default function NotesPage() {
  const { firebaseUser, userPrivate, isEmailVerified } = useAuth();
  const { addToast } = useToast();
  const navigate = useNavigate();

  const [notes, setNotes] = useState<StudyNote[]>([]);
  const [selectedNoteId, setSelectedNoteId] = useState<string | null>(null);
  const [searchTerm, setSearchTerm] = useState('');
  const [activeTab, setActiveTab] = useState<NoteTab>('explain');

  // Upload composer state
  const [showUpload, setShowUpload] = useState(false);
  const [uploadMode, setUploadMode] = useState<'file' | 'paste'>('file');
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [pastedText, setPastedText] = useState('');
  const [noteTitle, setNoteTitle] = useState('');
  const [courseCode, setCourseCode] = useState('GET 201');
  const [processingStep, setProcessingStep] = useState('');
  const [progressPct, setProgressPct] = useState(0);
  const [isProcessing, setIsProcessing] = useState(false);

  // Flashcards state
  const [cardIndex, setCardIndex] = useState(0);
  const [cardFlipped, setCardFlipped] = useState(false);

  // Ask-this-document chat state
  const [docChat, setDocChat] = useState<{ role: 'user' | 'assistant'; content: string }[]>([]);
  const [docQuestion, setDocQuestion] = useState('');
  const [askingDoc, setAskingDoc] = useState(false);
  const docBottomRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!firebaseUser) {
      setNotes([]);
      return;
    }

    try {
      const cached = localStorage.getItem(`${LOCAL_NOTES_CACHE}_${firebaseUser.uid}`);
      if (cached) {
        const parsed = JSON.parse(cached) as StudyNote[];
        setNotes(parsed);
        if (parsed.length > 0 && !selectedNoteId) setSelectedNoteId(parsed[0].id);
      }
    } catch {
      // ignore
    }

    const q = query(
      collection(db, 'notes'),
      where('uid', '==', firebaseUser.uid),
      orderBy('createdAt', 'desc')
    );

    const unsub = onSnapshot(
      q,
      (snap) => {
        const list = snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<StudyNote, 'id'>) }));
        setNotes(list);
        if (list.length > 0 && !selectedNoteId) {
          setSelectedNoteId(list[0].id);
        }
        try {
          localStorage.setItem(`${LOCAL_NOTES_CACHE}_${firebaseUser.uid}`, JSON.stringify(list.slice(0, 20)));
        } catch {
          // ignore
        }
      },
      () => {
        // stay on offline cache
      }
    );

    return unsub;
  }, [firebaseUser]);

  const activeNote = useMemo(
    () => notes.find((n) => n.id === selectedNoteId) || null,
    [notes, selectedNoteId]
  );

  useEffect(() => {
    setCardIndex(0);
    setCardFlipped(false);
    setDocChat([]);
  }, [selectedNoteId]);

  useEffect(() => {
    docBottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [docChat.length, askingDoc]);

  const filteredNotes = useMemo(() => {
    if (!searchTerm.trim()) return notes;
    const needle = searchTerm.toLowerCase();
    return notes.filter(
      (n) =>
        n.title.toLowerCase().includes(needle) ||
        n.courseCode.toLowerCase().includes(needle)
    );
  }, [notes, searchTerm]);

  const handleUploadAndExplain = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firebaseUser || !isEmailVerified) {
      addToast('Sign in with your verified NIGINE account to upload notes.', 'warning');
      navigate('/auth');
      return;
    }

    if (uploadMode === 'file' && !selectedFile) {
      addToast('Choose a PDF, DOCX, PPTX, or note photo first.', 'warning');
      return;
    }
    if (uploadMode === 'paste' && pastedText.trim().length < 40) {
      addToast('Paste at least a few lines of lecture notes.', 'warning');
      return;
    }

    setIsProcessing(true);
    setProgressPct(10);
    setProcessingStep('Preparing study material...');

    try {
      const noteId = `note_${firebaseUser.uid.slice(0, 8)}_${Date.now()}`;
      let storagePath = '';
      let fileUrl = '';
      let fileName = '';
      let fileType: StudyNote['fileType'] = 'text';
      let combinedExtractedText = '';
      const mergedSections: StudyNote['sections'] = [];
      const mergedGlossary: StudyNote['glossary'] = [];
      const mergedFormulas: StudyNote['formulas'] = [];
      const mergedExamQs: StudyNote['examQuestions'] = [];
      const mergedFlashcards: StudyNote['flashcards'] = [];
      const summaries: string[] = [];

      const finalTitle =
        noteTitle.trim() ||
        (selectedFile ? selectedFile.name.replace(/\.[^.]+$/, '') : `${courseCode} Lecture Notes`);

      if (uploadMode === 'file' && selectedFile) {
        fileName = selectedFile.name;
        setProcessingStep('Extracting text / preparing OCR...');
        setProgressPct(22);
        const extracted = await extractStudyFile(selectedFile);
        fileType = extracted.fileType;

        // Upload original file privately to Firebase Storage (best-effort; never blocks AI explain if storage rules/quota differ)
        try {
          setProcessingStep('Saving private copy to your storage...');
          setProgressPct(35);
          const safeName = `${Date.now()}_${selectedFile.name.replace(/[^a-zA-Z0-9._-]/g, '_')}`;
          storagePath = `notes/${firebaseUser.uid}/${safeName}`;
          const storageRef = ref(storage, storagePath);
          await uploadBytes(storageRef, selectedFile, { contentType: selectedFile.type || 'application/octet-stream' });
          fileUrl = await getDownloadURL(storageRef);
        } catch {
          storagePath = '';
          fileUrl = '';
        }

        if (extracted.fileBase64 && extracted.mimeType) {
          setProcessingStep('Running OCR & engineering breakdown with Engi...');
          setProgressPct(60);
          const res = await postAi<AiNoteResponse>('notes', {
            title: finalTitle,
            fileBase64: extracted.fileBase64,
            mimeType: extracted.mimeType,
          });
          combinedExtractedText = res.extractedText || extracted.previewExcerpt;
          if (res.summary) summaries.push(res.summary);
          (res.sections || []).forEach((s, i) =>
            mergedSections.push({ heading: s.heading, explanation: s.explanation, sourceRef: `Section ${i + 1}` })
          );
          (res.glossary || []).forEach((g) => mergedGlossary.push(g));
          (res.formulaSheet || []).forEach((f) =>
            mergedFormulas.push({ name: f.name, formula: f.latex, variables: f.units })
          );
          (res.likelyExamQuestions || []).forEach((q) =>
            mergedExamQs.push({ question: q, keyPoints: '' })
          );
          (res.flashcards || []).forEach((c) => mergedFlashcards.push(c));
        } else {
          const chunks = extracted.textChunks;
          for (let i = 0; i < chunks.length; i++) {
            setProcessingStep(`Analyzing chunk ${i + 1} of ${chunks.length} with Engi...`);
            setProgressPct(40 + Math.round(((i + 1) / chunks.length) * 48));
            const res = await postAi<AiNoteResponse>('notes', {
              title: `${finalTitle} (Part ${i + 1})`,
              textChunk: chunks[i],
            });
            combinedExtractedText += `\n\n[Part ${i + 1}]\n${res.extractedText || chunks[i]}`;
            if (res.summary) summaries.push(res.summary);
            (res.sections || []).forEach((s) =>
              mergedSections.push({ heading: s.heading, explanation: s.explanation, sourceRef: `Part ${i + 1}` })
            );
            (res.glossary || []).forEach((g) => mergedGlossary.push(g));
            (res.formulaSheet || []).forEach((f) =>
              mergedFormulas.push({ name: f.name, formula: f.latex, variables: f.units })
            );
            (res.likelyExamQuestions || []).forEach((q) =>
              mergedExamQs.push({ question: q, keyPoints: '' })
            );
            (res.flashcards || []).forEach((c) => mergedFlashcards.push(c));
          }
        }
      } else {
        const chunks = splitTextIntoChunks(pastedText);
        for (let i = 0; i < chunks.length; i++) {
          setProcessingStep(`Explaining section ${i + 1} of ${chunks.length}...`);
          setProgressPct(30 + Math.round(((i + 1) / chunks.length) * 58));
          const res = await postAi<AiNoteResponse>('notes', {
            title: `${finalTitle} (Part ${i + 1})`,
            textChunk: chunks[i],
          });
          combinedExtractedText += `\n\n[Part ${i + 1}]\n${res.extractedText || chunks[i]}`;
          if (res.summary) summaries.push(res.summary);
          (res.sections || []).forEach((s) =>
            mergedSections.push({ heading: s.heading, explanation: s.explanation, sourceRef: `Part ${i + 1}` })
          );
          (res.glossary || []).forEach((g) => mergedGlossary.push(g));
          (res.formulaSheet || []).forEach((f) =>
            mergedFormulas.push({ name: f.name, formula: f.latex, variables: f.units })
          );
          (res.likelyExamQuestions || []).forEach((q) =>
            mergedExamQs.push({ question: q, keyPoints: '' })
          );
          (res.flashcards || []).forEach((c) => mergedFlashcards.push(c));
        }
      }

      setProcessingStep('Saving structured study pack...');
      setProgressPct(94);

      const now = new Date().toISOString();
      const newNote: Omit<StudyNote, 'id'> = {
        uid: firebaseUser.uid,
        title: finalTitle.slice(0, 150),
        courseCode: courseCode.trim().toUpperCase() || 'GENERAL',
        fileType,
        fileName,
        storagePath,
        fileUrl,
        summary: summaries.join('\n\n'),
        sections: mergedSections,
        glossary: mergedGlossary,
        formulas: mergedFormulas,
        examQuestions: mergedExamQs,
        flashcards: mergedFlashcards,
        rawTextExcerpt: combinedExtractedText.trim().slice(0, 18000),
        createdAt: now,
        updatedAt: now,
      };

      await setDoc(doc(db, 'notes', noteId), newNote);

      // Save searchable chunks in noteChunks for large document Q&A
      const storedChunks = splitTextIntoChunks(combinedExtractedText, 6000);
      for (let i = 0; i < Math.min(storedChunks.length, 4); i++) {
        await setDoc(doc(db, 'noteChunks', `${noteId}_c${i}`), {
          uid: firebaseUser.uid,
          noteId,
          index: i,
          label: `Section ${i + 1}`,
          text: storedChunks[i],
        });
      }

      await recordStudyActivity({
        uid: firebaseUser.uid,
        currentStreak: userPrivate?.streakCount,
        lastStudyDate: userPrivate?.lastStudyDate,
        currentQuestions: userPrivate?.totalQuestionsAnswered,
        currentCorrect: userPrivate?.totalCorrectAnswers,
      });

      setSelectedNoteId(noteId);
      setActiveTab('explain');
      setShowUpload(false);
      setSelectedFile(null);
      setPastedText('');
      setNoteTitle('');
      addToast('Study pack ready! Sections, formulas, flashcards & document chat unlocked.', 'success');
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Failed to analyze notes.';
      addToast(msg, 'error');
    } finally {
      setIsProcessing(false);
      setProcessingStep('');
      setProgressPct(0);
    }
  };

  const handleDeleteNote = async (note: StudyNote) => {
    try {
      await deleteDoc(doc(db, 'notes', note.id));
      // Clean up note chunks
      const chunkQ = query(
        collection(db, 'noteChunks'),
        where('uid', '==', note.uid),
        where('noteId', '==', note.id)
      );
      const chunkSnap = await getDocs(chunkQ);
      await Promise.all(chunkSnap.docs.map((d) => deleteDoc(d.ref)));

      // Delete private Storage file if stored
      if (note.storagePath) {
        try {
          await deleteObject(ref(storage, note.storagePath));
        } catch {
          // ignore if already removed
        }
      }

      if (selectedNoteId === note.id) {
        const remaining = notes.filter((n) => n.id !== note.id);
        setSelectedNoteId(remaining[0]?.id || null);
      }
      addToast('Note and private file permanently deleted.', 'info');
    } catch {
      addToast('Could not delete note right now.', 'error');
    }
  };

  const handleAskDocument = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeNote || !docQuestion.trim() || askingDoc) return;
    if (!firebaseUser || !isEmailVerified) {
      addToast('Sign in to ask questions about your note.', 'warning');
      return;
    }

    const qText = docQuestion.trim();
    const documentBody =
      activeNote.rawTextExcerpt ||
      activeNote.sections.map((s) => `[${s.heading}]\n${s.explanation}`).join('\n\n');

    const prior = docChat.slice(-6);
    const nextChat = [...docChat, { role: 'user' as const, content: qText }, { role: 'assistant' as const, content: '' }];
    setDocChat(nextChat);
    setDocQuestion('');
    setAskingDoc(true);

    let accumulated = '';
    try {
      await streamAi(
        'notes-chat',
        {
          question: qText,
          documentText: documentBody,
          documentTitle: activeNote.title,
          history: prior,
        },
        (delta) => {
          accumulated += delta;
          setDocChat((prev) =>
            prev.map((m, idx) => (idx === prev.length - 1 ? { ...m, content: accumulated } : m))
          );
        }
      );
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Document chat failed.';
      addToast(msg, 'error');
      setDocChat((prev) =>
        prev.map((m, idx) => (idx === prev.length - 1 ? { ...m, content: `**Error:** ${msg}` } : m))
      );
    } finally {
      setAskingDoc(false);
    }
  };

  const launchCbtFromNote = (note: StudyNote) => {
    try {
      sessionStorage.setItem(
        'nigine_cbt_from_note',
        JSON.stringify({
          title: note.title,
          courseCode: note.courseCode,
          sourceText: (
            note.rawTextExcerpt ||
            note.sections.map((s) => `${s.heading}: ${s.explanation}`).join('\n')
          ).slice(0, 12000),
        })
      );
    } catch {
      // ignore
    }
    navigate(`/cbt?course=${encodeURIComponent(note.courseCode)}&fromNote=1`);
  };

  return (
    <div className="min-h-screen pt-20 pb-24 lg:pb-10 bg-paper-50 dark:bg-ink-950">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        {/* Header */}
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 pb-5 border-b border-ink-900/10 dark:border-paper-100/10">
          <div>
            <div className="flex items-center gap-2 text-xs font-mono uppercase tracking-wider text-signal-600 dark:text-signal-400">
              <FileUp className="w-4 h-4" />
              <span>Private Notes Explainer · PDF, DOCX, PPTX & OCR Photos</span>
            </div>
            <h1 className="text-2xl sm:text-3xl font-display font-bold text-ink-900 dark:text-paper-50 mt-1">
              Turn handouts & board photos into study packs
            </h1>
          </div>

          <button
            type="button"
            onClick={() => setShowUpload((v) => !v)}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-signal-500 text-white text-sm font-semibold hover:bg-signal-600 transition-colors self-start md:self-auto"
          >
            <Plus className="w-4 h-4" />
            <span>{showUpload ? 'Close uploader' : 'Upload notes or slides'}</span>
          </button>
        </div>

        {/* Privacy Assurance Strip */}
        <div className="mt-4 px-4 py-2.5 rounded-xl bg-ink-900/[0.03] dark:bg-paper-100/[0.04] border border-ink-900/10 dark:border-paper-100/10 flex flex-wrap items-center justify-between gap-2 text-xs text-ink-600 dark:text-paper-300">
          <span className="inline-flex items-center gap-2">
            <Lock className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
            Your uploaded lecture files are private to your account only and can be permanently deleted anytime.
          </span>
          {!firebaseUser && (
            <Link to="/auth" className="font-semibold text-signal-600 dark:text-signal-400 hover:underline">
              Sign in to upload
            </Link>
          )}
        </div>

        {/* Upload Drawer */}
        {showUpload && (
          <form
            onSubmit={handleUploadAndExplain}
            className="mt-5 p-5 sm:p-6 rounded-2xl border border-signal-500/30 bg-white dark:bg-ink-900 shadow-lg"
          >
            <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
              <h2 className="text-base font-display font-bold text-ink-900 dark:text-paper-50">
                Upload handout, slides, or board photo
              </h2>
              <div className="inline-flex rounded-lg border border-ink-900/15 dark:border-paper-100/15 p-0.5 bg-paper-50 dark:bg-ink-950">
                <button
                  type="button"
                  onClick={() => setUploadMode('file')}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors ${
                    uploadMode === 'file'
                      ? 'bg-ink-900 text-paper-50 dark:bg-paper-100 dark:text-ink-950'
                      : 'text-ink-600 dark:text-paper-400'
                  }`}
                >
                  Upload file / photo
                </button>
                <button
                  type="button"
                  onClick={() => setUploadMode('paste')}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors ${
                    uploadMode === 'paste'
                      ? 'bg-ink-900 text-paper-50 dark:bg-paper-100 dark:text-ink-950'
                      : 'text-ink-600 dark:text-paper-400'
                  }`}
                >
                  Paste note text
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 mb-4">
              <div className="sm:col-span-2">
                <label className="block text-[11px] font-mono uppercase tracking-wider text-ink-500 dark:text-paper-400 mb-1">
                  Note Title
                </label>
                <input
                  type="text"
                  value={noteTitle}
                  onChange={(e) => setNoteTitle(e.target.value)}
                  placeholder="e.g. Week 4 — Rankine Steam Cycle & Reheat"
                  className="w-full px-3 py-2 text-sm rounded-lg border border-ink-900/15 dark:border-paper-100/15 bg-paper-50 dark:bg-ink-950 text-ink-900 dark:text-paper-100"
                />
              </div>
              <div>
                <label className="block text-[11px] font-mono uppercase tracking-wider text-ink-500 dark:text-paper-400 mb-1">
                  Course Code
                </label>
                <input
                  type="text"
                  value={courseCode}
                  onChange={(e) => setCourseCode(e.target.value.toUpperCase())}
                  placeholder="MEE 203"
                  className="w-full px-3 py-2 text-sm rounded-lg border border-ink-900/15 dark:border-paper-100/15 bg-paper-50 dark:bg-ink-950 text-ink-900 dark:text-paper-100 font-mono"
                />
              </div>
            </div>

            {uploadMode === 'file' ? (
              <label className="flex flex-col items-center justify-center border-2 border-dashed border-ink-900/20 dark:border-paper-100/20 rounded-xl p-6 cursor-pointer hover:border-signal-500 transition-colors bg-paper-50/70 dark:bg-ink-950/60">
                <FileUp className="w-8 h-8 text-signal-500 mb-2" />
                <span className="text-sm font-semibold text-ink-900 dark:text-paper-100">
                  {selectedFile ? selectedFile.name : 'Click to choose PDF, DOCX, PPTX, or Note Photo'}
                </span>
                <span className="text-xs text-ink-500 dark:text-paper-400 mt-1">
                  Handwritten pages & whiteboard photos supported via OCR · Max 10 MB
                </span>
                <input
                  type="file"
                  accept=".pdf,.docx,.pptx,.txt,image/jpeg,image/png,image/webp"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0] || null;
                    setSelectedFile(f);
                    if (f && !noteTitle) setNoteTitle(f.name.replace(/\.[^.]+$/, ''));
                  }}
                />
              </label>
            ) : (
              <textarea
                rows={6}
                value={pastedText}
                onChange={(e) => setPastedText(e.target.value)}
                placeholder="Paste your lecturer's handout text, lab manual notes, or typed summaries here..."
                className="w-full rounded-xl border border-ink-900/15 dark:border-paper-100/15 bg-paper-50 dark:bg-ink-950 px-3.5 py-2.5 text-sm text-ink-900 dark:text-paper-100"
              />
            )}

            {isProcessing && (
              <div className="mt-4">
                <div className="flex items-center justify-between text-xs text-ink-700 dark:text-paper-200 mb-1.5">
                  <span className="inline-flex items-center gap-2">
                    <Loader2 className="w-3.5 h-3.5 animate-spin text-signal-500" />
                    {processingStep}
                  </span>
                  <span className="font-mono">{progressPct}%</span>
                </div>
                <div className="h-2 rounded-full bg-ink-900/10 dark:bg-paper-100/10 overflow-hidden">
                  <div
                    className="h-full bg-signal-500 transition-all duration-300"
                    style={{ width: `${progressPct}%` }}
                  />
                </div>
              </div>
            )}

            <div className="flex justify-end gap-2 mt-4">
              <button
                type="button"
                disabled={isProcessing}
                onClick={() => setShowUpload(false)}
                className="px-4 py-2 text-xs font-medium rounded-lg border border-ink-900/15 dark:border-paper-100/15 text-ink-700 dark:text-paper-300"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={isProcessing}
                className="px-5 py-2 text-xs font-semibold rounded-lg bg-signal-500 text-white hover:bg-signal-600 disabled:opacity-50 inline-flex items-center gap-2"
              >
                <Sparkles className="w-3.5 h-3.5" />
                <span>{isProcessing ? 'Processing...' : 'Explain & build study pack'}</span>
              </button>
            </div>
          </form>
        )}

        {/* Main Notes Library + Reader Grid */}
        <div className="mt-6 grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          {/* Library Sidebar */}
          <aside className="lg:col-span-4 xl:col-span-3 rounded-2xl border border-ink-900/10 dark:border-paper-100/10 bg-white dark:bg-ink-900 p-4">
            <div className="flex items-center justify-between mb-3">
              <h2 className="text-xs font-mono uppercase tracking-wider text-ink-500 dark:text-paper-400">
                My Study Library ({notes.length})
              </h2>
            </div>

            <div className="relative mb-3">
              <Search className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-ink-400" />
              <input
                type="text"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder="Filter by course or title..."
                className="w-full pl-8 pr-3 py-1.5 text-xs rounded-lg border border-ink-900/15 dark:border-paper-100/15 bg-paper-50 dark:bg-ink-950 text-ink-900 dark:text-paper-100"
              />
            </div>

            <div className="space-y-2 max-h-[540px] overflow-y-auto pr-1">
              {filteredNotes.length === 0 ? (
                <div className="py-8 text-center">
                  <FileText className="w-7 h-7 text-ink-400 mx-auto mb-2" />
                  <p className="text-xs text-ink-500 dark:text-paper-400">
                    No notes uploaded yet. Upload a PDF, slide deck, or board photo to get started.
                  </p>
                </div>
              ) : (
                filteredNotes.map((n) => (
                  <div
                    key={n.id}
                    onClick={() => setSelectedNoteId(n.id)}
                    className={`group p-3 rounded-xl border cursor-pointer transition-colors ${
                      selectedNoteId === n.id
                        ? 'border-signal-500 bg-signal-500/10'
                        : 'border-ink-900/10 dark:border-paper-100/10 hover:border-ink-900/25 dark:hover:border-paper-100/25'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5 text-[10px] font-mono text-signal-600 dark:text-signal-400">
                          {n.fileType === 'image' ? (
                            <FileImage className="w-3 h-3" />
                          ) : (
                            <FileText className="w-3 h-3" />
                          )}
                          <span>{n.courseCode}</span>
                          <span className="text-ink-400">· {n.fileType.toUpperCase()}</span>
                        </div>
                        <p className="text-xs font-semibold text-ink-900 dark:text-paper-100 mt-0.5 line-clamp-2">
                          {n.title}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          handleDeleteNote(n);
                        }}
                        title="Delete note and private file"
                        className="p-1 text-ink-400 hover:text-red-500 shrink-0"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>
          </aside>

          {/* Study Pack Viewer */}
          <section className="lg:col-span-8 xl:col-span-9 rounded-2xl border border-ink-900/10 dark:border-paper-100/10 bg-white dark:bg-ink-900 overflow-hidden min-h-[560px]">
            {!activeNote ? (
              <div className="p-8 sm:p-12 text-center max-w-lg mx-auto">
                <div className="w-12 h-12 rounded-2xl bg-signal-500/10 text-signal-500 flex items-center justify-center mx-auto mb-4">
                  <BookOpen className="w-6 h-6" />
                </div>
                <h2 className="text-lg font-display font-bold text-ink-900 dark:text-paper-50">
                  Your private engineering study vault
                </h2>
                <p className="text-sm text-ink-600 dark:text-paper-300 mt-2">
                  Upload any lecture PDF, PowerPoint slide deck, Word handout, or photo of handwritten notes. Engi breaks it down section by section, builds a KaTeX formula sheet and flashcards, and lets you generate a real CBT test from that exact note.
                </p>
                <button
                  type="button"
                  onClick={() => setShowUpload(true)}
                  className="mt-5 inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-signal-500 text-white text-sm font-semibold hover:bg-signal-600"
                >
                  <FileUp className="w-4 h-4" />
                  Upload your first note
                </button>
              </div>
            ) : (
              <div>
                {/* Note Header */}
                <div className="p-5 border-b border-ink-900/10 dark:border-paper-100/10 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <div className="text-xs font-mono text-signal-600 dark:text-signal-400">
                      {activeNote.courseCode} · {activeNote.fileName || activeNote.fileType.toUpperCase()}
                    </div>
                    <h2 className="text-xl font-display font-bold text-ink-900 dark:text-paper-50 mt-0.5">
                      {activeNote.title}
                    </h2>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => launchCbtFromNote(activeNote)}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-signal-500 text-white text-xs font-semibold hover:bg-signal-600 transition-colors"
                    >
                      <Zap className="w-3.5 h-3.5" />
                      Generate CBT from these notes
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDeleteNote(activeNote)}
                      className="inline-flex items-center gap-1 px-3 py-2 rounded-lg border border-ink-900/15 dark:border-paper-100/15 text-xs text-ink-600 dark:text-paper-300 hover:border-red-500 hover:text-red-500"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      Delete
                    </button>
                  </div>
                </div>

                {/* Tabs */}
                <div className="flex overflow-x-auto border-b border-ink-900/10 dark:border-paper-100/10 px-4 bg-paper-50/70 dark:bg-ink-950/60">
                  {(
                    [
                      { id: 'explain', label: 'Explanation', icon: <BookOpen className="w-3.5 h-3.5" /> },
                      {
                        id: 'glossary',
                        label: `Glossary & Formulas (${activeNote.glossary.length + activeNote.formulas.length})`,
                        icon: <Layers className="w-3.5 h-3.5" />,
                      },
                      {
                        id: 'exam',
                        label: `Exam Qs (${activeNote.examQuestions.length})`,
                        icon: <HelpCircle className="w-3.5 h-3.5" />,
                      },
                      {
                        id: 'flashcards',
                        label: `Flashcards (${activeNote.flashcards.length})`,
                        icon: <RotateCw className="w-3.5 h-3.5" />,
                      },
                      {
                        id: 'ask',
                        label: 'Ask this document',
                        icon: <MessageSquare className="w-3.5 h-3.5" />,
                      },
                    ] as { id: NoteTab; label: string; icon: React.ReactNode }[]
                  ).map((t) => (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => setActiveTab(t.id)}
                      className={`shrink-0 inline-flex items-center gap-1.5 px-3.5 py-3 text-xs font-semibold border-b-2 transition-colors ${
                        activeTab === t.id
                          ? 'border-signal-500 text-signal-600 dark:text-signal-400'
                          : 'border-transparent text-ink-600 dark:text-paper-400 hover:text-ink-900 dark:hover:text-paper-100'
                      }`}
                    >
                      {t.icon}
                      <span>{t.label}</span>
                    </button>
                  ))}
                </div>

                {/* Tab Content */}
                <div className="p-5 sm:p-6">
                  {activeTab === 'explain' && (
                    <div className="space-y-6">
                      {activeNote.summary && (
                        <div className="p-4 rounded-xl bg-signal-500/5 border border-signal-500/20">
                          <h3 className="text-xs font-mono uppercase tracking-wider text-signal-600 dark:text-signal-400 mb-1.5">
                            Plain-Language Overview
                          </h3>
                          <RichMathContent content={activeNote.summary} />
                        </div>
                      )}

                      <div className="space-y-4">
                        {activeNote.sections.map((sec, i) => (
                          <article
                            key={i}
                            className="p-4 rounded-xl border border-ink-900/10 dark:border-paper-100/10 bg-paper-50/50 dark:bg-ink-950/60"
                          >
                            <div className="flex items-center justify-between gap-2 mb-2">
                              <h4 className="text-base font-display font-bold text-ink-900 dark:text-paper-50">
                                {sec.heading}
                              </h4>
                              {sec.sourceRef && (
                                <span className="text-[10px] font-mono text-ink-500 dark:text-paper-400">
                                  {sec.sourceRef}
                                </span>
                              )}
                            </div>
                            <RichMathContent content={sec.explanation} />
                          </article>
                        ))}
                      </div>
                    </div>
                  )}

                  {activeTab === 'glossary' && (
                    <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
                      <div>
                        <h3 className="text-xs font-mono uppercase tracking-wider text-ink-500 dark:text-paper-400 mb-3">
                          Formula Sheet
                        </h3>
                        {activeNote.formulas.length === 0 ? (
                          <p className="text-xs text-ink-500">No formulas extracted from this note.</p>
                        ) : (
                          <div className="space-y-3">
                            {activeNote.formulas.map((f, idx) => (
                              <div
                                key={idx}
                                className="p-3.5 rounded-xl border border-ink-900/10 dark:border-paper-100/10 bg-paper-50 dark:bg-ink-950"
                              >
                                <div className="text-xs font-semibold text-ink-900 dark:text-paper-100">
                                  {f.name}
                                </div>
                                <div className="mt-1">
                                  <RichMathContent
                                    content={
                                      f.formula.includes('$') ? f.formula : `$$${f.formula}$$`
                                    }
                                  />
                                </div>
                                {f.variables && (
                                  <p className="text-[11px] font-mono text-ink-500 dark:text-paper-400 mt-1">
                                    Units / Variables: {f.variables}
                                  </p>
                                )}
                              </div>
                            ))}
                          </div>
                        )}
                      </div>

                      <div>
                        <h3 className="text-xs font-mono uppercase tracking-wider text-ink-500 dark:text-paper-400 mb-3">
                          Key Terms Glossary
                        </h3>
                        {activeNote.glossary.length === 0 ? (
                          <p className="text-xs text-ink-500">No glossary entries extracted.</p>
                        ) : (
                          <div className="space-y-2.5">
                            {activeNote.glossary.map((g, idx) => (
                              <div
                                key={idx}
                                className="p-3 rounded-xl border border-ink-900/10 dark:border-paper-100/10"
                              >
                                <div className="text-xs font-bold text-ink-900 dark:text-paper-100">
                                  {g.term}
                                </div>
                                <p className="text-xs text-ink-600 dark:text-paper-300 mt-1 leading-relaxed">
                                  {g.definition}
                                </p>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    </div>
                  )}

                  {activeTab === 'exam' && (
                    <div className="space-y-3">
                      {activeNote.examQuestions.length === 0 ? (
                        <p className="text-sm text-ink-500">
                          No likely exam questions saved for this note. Try generating a CBT directly!
                        </p>
                      ) : (
                        activeNote.examQuestions.map((eq, idx) => (
                          <div
                            key={idx}
                            className="p-4 rounded-xl border border-ink-900/10 dark:border-paper-100/10 bg-paper-50/70 dark:bg-ink-950/60"
                          >
                            <div className="text-[11px] font-mono text-signal-600 dark:text-signal-400 mb-1">
                              LIKELY EXAM QUESTION #{idx + 1}
                            </div>
                            <RichMathContent content={eq.question} />
                            {eq.keyPoints && (
                              <p className="text-xs text-ink-500 dark:text-paper-400 mt-2">
                                {eq.keyPoints}
                              </p>
                            )}
                          </div>
                        ))
                      )}
                    </div>
                  )}

                  {activeTab === 'flashcards' && (
                    <div>
                      {activeNote.flashcards.length === 0 ? (
                        <p className="text-sm text-ink-500">No flashcards generated for this note.</p>
                      ) : (
                        <div className="max-w-xl mx-auto py-4">
                          <div className="text-center text-xs font-mono text-ink-500 mb-3">
                            Card {cardIndex + 1} of {activeNote.flashcards.length} · Tap card to flip
                          </div>
                          <button
                            type="button"
                            onClick={() => setCardFlipped((f) => !f)}
                            className="w-full min-h-[220px] p-6 rounded-2xl border-2 border-ink-900/15 dark:border-paper-100/15 bg-paper-50 dark:bg-ink-950 text-left flex flex-col justify-between hover:border-signal-500 transition-colors"
                          >
                            <span className="text-[11px] font-mono uppercase tracking-wider text-signal-600 dark:text-signal-400">
                              {cardFlipped ? 'Answer' : 'Prompt'}
                            </span>
                            <div className="my-4">
                              <RichMathContent
                                content={
                                  cardFlipped
                                    ? activeNote.flashcards[cardIndex].back
                                    : activeNote.flashcards[cardIndex].front
                                }
                              />
                            </div>
                            <span className="text-[11px] text-ink-400 inline-flex items-center gap-1">
                              <RotateCw className="w-3 h-3" />
                              Click to flip
                            </span>
                          </button>

                          <div className="flex items-center justify-between mt-4">
                            <button
                              type="button"
                              disabled={cardIndex === 0}
                              onClick={() => {
                                setCardIndex((i) => Math.max(0, i - 1));
                                setCardFlipped(false);
                              }}
                              className="inline-flex items-center gap-1 px-4 py-2 rounded-lg border border-ink-900/15 dark:border-paper-100/15 text-xs font-medium disabled:opacity-40"
                            >
                              <ChevronLeft className="w-4 h-4" />
                              Previous
                            </button>
                            <button
                              type="button"
                              disabled={cardIndex >= activeNote.flashcards.length - 1}
                              onClick={() => {
                                setCardIndex((i) => Math.min(activeNote.flashcards.length - 1, i + 1));
                                setCardFlipped(false);
                              }}
                              className="inline-flex items-center gap-1 px-4 py-2 rounded-lg bg-ink-900 dark:bg-paper-100 text-paper-50 dark:text-ink-950 text-xs font-semibold disabled:opacity-40"
                            >
                              Next
                              <ChevronRight className="w-4 h-4" />
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  )}

                  {activeTab === 'ask' && (
                    <div className="flex flex-col h-[460px]">
                      <div className="text-xs text-ink-600 dark:text-paper-300 mb-3">
                        Engi answers strictly from <strong>{activeNote.title}</strong> and cites which section or part it used.
                      </div>
                      <div className="flex-1 overflow-y-auto space-y-3 pr-1 mb-3">
                        {docChat.length === 0 ? (
                          <div className="p-4 rounded-xl bg-paper-50 dark:bg-ink-950 text-xs text-ink-500">
                            Try asking: "Summarize the key assumptions in Section 1" or "What formula does this handout give for head loss?"
                          </div>
                        ) : (
                          docChat.map((m, idx) => (
                            <div
                              key={idx}
                              className={`p-3.5 rounded-xl text-sm ${
                                m.role === 'user'
                                  ? 'bg-ink-900 dark:bg-paper-100 text-paper-50 dark:text-ink-950 ml-8'
                                  : 'bg-paper-50 dark:bg-ink-950 border border-ink-900/10 dark:border-paper-100/10 mr-4'
                              }`}
                            >
                              {m.role === 'user' ? (
                                m.content
                              ) : m.content ? (
                                <RichMathContent content={m.content} />
                              ) : (
                                <Loader2 className="w-4 h-4 animate-spin text-signal-500" />
                              )}
                            </div>
                          ))
                        )}
                        <div ref={docBottomRef} />
                      </div>
                      <form onSubmit={handleAskDocument} className="flex gap-2">
                        <input
                          type="text"
                          value={docQuestion}
                          onChange={(e) => setDocQuestion(e.target.value)}
                          placeholder="Ask a question grounded only in this uploaded note..."
                          className="flex-1 px-3.5 py-2.5 text-sm rounded-xl border border-ink-900/15 dark:border-paper-100/15 bg-paper-50 dark:bg-ink-950 text-ink-900 dark:text-paper-100"
                        />
                        <button
                          type="submit"
                          disabled={askingDoc || !docQuestion.trim()}
                          className="px-4 py-2.5 rounded-xl bg-signal-500 text-white text-xs font-semibold inline-flex items-center gap-1.5 hover:bg-signal-600 disabled:opacity-40"
                        >
                          <Send className="w-3.5 h-3.5" />
                          Ask
                        </button>
                      </form>
                    </div>
                  )}
                </div>
              </div>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}

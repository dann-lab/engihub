import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  onSnapshot,
  orderBy,
  query,
  setDoc,
  where,
} from 'firebase/firestore';
import {
  AlertTriangle,
  BookOpen,
  BookmarkPlus,
  Bot,
  CheckCircle2,
  ChevronRight,
  Compass,
  FileImage,
  Flag,
  GraduationCap,
  HelpCircle,
  Layers,
  Loader2,
  MessageSquarePlus,
   Mic,
  MicOff,
  Pause,
  Play,
  Search,
  Send,
  Share2,
  SlidersHorizontal,
  Sparkles,
  Square,
  Trash2,
  Volume2,
  Wand2,
  X,
  Zap,
} from 'lucide-react';
import { db } from '../lib/firebase';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { apiStream } from '../lib/api';
import { recordStudyActivity } from '../lib/streakUtils';
import { RichMathContent } from '../components/ui/RichMathContent';
import { ENGINEERING_DISCIPLINES, ENGINEERING_LEVELS } from '../data/universities';
import { TutorMessage, TutorMode, TutorSession } from '../types';

const MODE_OPTIONS: { id: TutorMode; label: string; hint: string; icon: React.ReactNode }[] = [
  {
    id: 'new',
    label: "Explain like I'm new",
    hint: 'Baby steps from basics, every symbol defined',
    icon: <BookOpen className="w-3.5 h-3.5" />,
  },
  {
    id: 'exam',
    label: 'Exam mode',
    hint: 'Concise formulas, SI units, Nigerian exam traps',
    icon: <Zap className="w-3.5 h-3.5" />,
  },
  {
    id: 'deep',
    label: 'Deep dive',
    hint: 'Full derivations, assumptions & edge cases',
    icon: <Layers className="w-3.5 h-3.5" />,
  },
  {
    id: 'socratic',
    label: 'Socratic guide',
    hint: 'Guides you with questions instead of giving answers',
    icon: <HelpCircle className="w-3.5 h-3.5" />,
  },
  {
    id: 'reallife',
    label: 'Real-life example',
    hint: 'NEPA grid, generators, roads, refineries & telecoms',
    icon: <Compass className="w-3.5 h-3.5" />,
  },
  {
    id: 'checkwork',
    label: 'Check my working',
    hint: 'Paste your solution or upload photo to find mistakes',
    icon: <CheckCircle2 className="w-3.5 h-3.5" />,
  },
];

const STARTER_PROMPTS = [
  {
    course: 'CVE 305',
    text: 'Derive the bending stress formula σ = My/I and solve a worked example for a simply supported 6 m steel beam carrying 12 kN/m.',
  },
  {
    course: 'EEE 301',
    text: 'Explain power factor correction on Nigeria’s 50 Hz grid using an Ikeja workshop running induction motors at 0.72 lagging.',
  },
  {
    course: 'MEE 203',
    text: 'Walk me through the Steady Flow Energy Equation (SFEE) for a steam turbine with all SI units shown step by step.',
  },
  {
    course: 'CHE 302',
    text: 'Explain Reynolds number and Darcy-Weisbach head loss in a crude oil pipeline with a clear worked calculation.',
  },
];

const LOCAL_SESSIONS_KEY = 'nigine_tutor_sessions_cache_v1';

export default function TutorPage() {
  const { firebaseUser, profile, userPrivate } = useAuth();
  const { addToast } = useToast();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();

  const [department, setDepartment] = useState<string>(profile?.discipline || 'Mechanical Engineering');
  const [level, setLevel] = useState<string>(profile?.level || '300L');
  const [university, setUniversity] = useState(profile?.university || 'University of Lagos (UNILAG)');
  const [courseCode, setCourseCode] = useState(searchParams.get('course') || 'GET 201');
  const [mode, setMode] = useState<TutorMode>(userPrivate?.preferredTutorStyle || 'new');
  const [showContextPanel, setShowContextPanel] = useState(false);

  const [sessions, setSessions] = useState<TutorSession[]>([]);
  const [activeSessionId, setActiveSessionId] = useState<string | null>(null);
  const [messages, setMessages] = useState<TutorMessage[]>([]);
  const [sessionSearch, setSessionSearch] = useState('');
  const [courseFilter, setCourseFilter] = useState('ALL');

  const [input, setInput] = useState('');
  const [isStreaming, setIsStreaming] = useState(false);
  const [reportingMsg, setReportingMsg] = useState<TutorMessage | null>(null);
  const [reportReason, setReportReason] = useState('');
  const [submittingReport, setSubmittingReport] = useState(false);

  // Vision / photo attachment
  const [attachedImage, setAttachedImage] = useState<{ base64: string; mimeType: string; name: string } | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Speech-to-Text (STT) mic state
  const [isRecording, setIsRecording] = useState(false);

  // Text-to-Speech (TTS) speech synthesis state
  const [speakingMsgId, setSpeakingMsgId] = useState<string | null>(null);
  const [speakingPaused, setSpeakingPaused] = useState(false);

  // Voice Mode modal state
  const [voiceModeOpen, setVoiceModeOpen] = useState(false);

  const abortRef = useRef<AbortController | null>(null);
  const bottomRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (profile) {
      setDepartment(profile.discipline || 'Mechanical Engineering');
      setLevel(profile.level || '300L');
      setUniversity(profile.university || 'University of Lagos (UNILAG)');
    }
  }, [profile]);

  useEffect(() => {
    const topicParam = searchParams.get('topic');
    const courseParam = searchParams.get('course');
    if (courseParam) setCourseCode(courseParam);
    if (topicParam) {
      setInput(`Teach me "${topicParam}" for ${courseParam || 'my engineering exam'}.`);
    }
  }, [searchParams]);

  useEffect(() => {
    if (!firebaseUser) {
      setSessions([]);
      return;
    }

    try {
      const cached = localStorage.getItem(`${LOCAL_SESSIONS_KEY}_${firebaseUser.uid}`);
      if (cached) {
        setSessions(JSON.parse(cached));
      }
    } catch {
      // ignore
    }

    const q = query(
      collection(db, 'tutorSessions'),
      where('uid', '==', firebaseUser.uid),
      orderBy('updatedAt', 'desc')
    );

    const unsub = onSnapshot(
      q,
      (snap) => {
        const list = snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<TutorSession, 'id'>) }));
        setSessions(list);
        if (list.length > 0 && !activeSessionId) {
          setActiveSessionId(list[0].id);
          setMessages(list[0].messages || []);
          setCourseCode(list[0].courseCode || 'GET 201');
          setMode(list[0].mode || 'new');
        }
        try {
          localStorage.setItem(`${LOCAL_SESSIONS_KEY}_${firebaseUser.uid}`, JSON.stringify(list.slice(0, 25)));
        } catch {
          // ignore
        }
      },
      () => {
        // stay on cache
      }
    );

    return unsub;
  }, [firebaseUser]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length, isStreaming]);

  const uniqueCourses = useMemo(() => {
    const set = new Set<string>();
    sessions.forEach((s) => {
      if (s.courseCode) set.add(s.courseCode.toUpperCase());
    });
    return Array.from(set);
  }, [sessions]);

  const filteredSessions = useMemo(() => {
    let list = sessions;
    if (courseFilter !== 'ALL') {
      list = list.filter((s) => s.courseCode.toUpperCase() === courseFilter);
    }
    if (!sessionSearch.trim()) return list;
    const needle = sessionSearch.toLowerCase();
    return list.filter(
      (s) =>
        s.title.toLowerCase().includes(needle) ||
        s.courseCode.toLowerCase().includes(needle)
    );
  }, [sessions, courseFilter, sessionSearch]);

  const startNewSession = () => {
    setActiveSessionId(null);
    setMessages([]);
    setAttachedImage(null);
    setInput('');
  };

  const openSession = (s: TutorSession) => {
    setActiveSessionId(s.id);
    setMessages(s.messages || []);
    setCourseCode(s.courseCode || 'GET 201');
    setMode(s.mode || 'new');
    setAttachedImage(null);
  };

  const persistSession = async (sid: string, finalMessages: TutorMessage[], promptText: string) => {
    if (!firebaseUser) return;
    const now = new Date().toISOString();
    const title = promptText.slice(0, 50) || `${courseCode} Study Session`;
    const sessionData: Omit<TutorSession, 'id'> = {
      uid: firebaseUser.uid,
      title,
      courseCode: courseCode.toUpperCase() || 'GENERAL',
      discipline: department,
      level,
      mode,
      messages: finalMessages,
      createdAt: activeSessionId ? sessions.find((s) => s.id === sid)?.createdAt || now : now,
      updatedAt: now,
    };

    try {
      await setDoc(doc(db, 'tutorSessions', sid), sessionData, { merge: true });
    } catch {
      // offline cache fallback
    }
  };

  const handleDeleteSession = async (sid: string, e: React.MouseEvent) => {
    e.stopPropagation();
    try {
      await deleteDoc(doc(db, 'tutorSessions', sid));
      setSessions((prev) => prev.filter((s) => s.id !== sid));
      if (activeSessionId === sid) {
        startNewSession();
      }
      addToast('Chat session deleted.', 'info');
    } catch {
      addToast('Could not delete session.', 'error');
    }
  };

  const handleImageAttach = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 5 * 1024 * 1024) {
      addToast('Image is too large (max 5 MB).', 'error');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const base64 = String(reader.result || '');
      setAttachedImage({ base64, mimeType: file.type || 'image/jpeg', name: file.name });
      addToast('Photo attached for Engi vision analysis.', 'success');
    };
    reader.readAsDataURL(file);
  };

  const toggleSpeechRecognition = () => {
    const SpeechRecognitionAPI =
      (window as Window & { SpeechRecognition?: any; webkitSpeechRecognition?: any }).SpeechRecognition ||
      (window as Window & { SpeechRecognition?: any; webkitSpeechRecognition?: any }).webkitSpeechRecognition;

    if (!SpeechRecognitionAPI) {
      addToast('Voice input is not supported in this browser. Use Chrome or Edge.', 'warning');
      return;
    }

    if (isRecording) {
      setIsRecording(false);
      return;
    }

    try {
      const recognition = new SpeechRecognitionAPI();
      recognition.lang = 'en-NG';
      recognition.interimResults = true;
      recognition.maxAlternatives = 1;

      recognition.onstart = () => {
        setIsRecording(true);
        addToast('Listening in Nigerian English / Pidgin...', 'info');
      };

      recognition.onresult = (event: any) => {
        const transcript = event.results[0][0].transcript;
        setInput(transcript);
      };

      recognition.onerror = () => {
        setIsRecording(false);
        addToast('Microphone error or permission denied.', 'error');
      };

      recognition.onend = () => {
        setIsRecording(false);
      };

      recognition.start();
    } catch {
      setIsRecording(false);
      addToast('Could not start microphone.', 'error');
    }
  };

  const handleTextToSpeech = (msg: TutorMessage) => {
    if (!('speechSynthesis' in window)) {
      addToast('Text-to-speech is not supported in this browser.', 'warning');
      return;
    }

    const synth = window.speechSynthesis;

    if (speakingMsgId === msg.id) {
      if (synth.speaking) {
        if (speakingPaused) {
          synth.resume();
          setSpeakingPaused(false);
          return;
        } else {
          synth.pause();
          setSpeakingPaused(true);
          return;
        }
      }
    }

    synth.cancel();
    setSpeakingMsgId(msg.id);
    setSpeakingPaused(false);

    // Clean up markdown / KaTeX symbols for natural speech reading
    const cleanText = msg.content
      .replace(/```[\s\S]*?```/g, ' code block ')
      .replace(/\$\$[\s\S]*?\$\$/g, ' formula ')
      .replace(/\$[^$]+\$/g, ' term ')
      .replace(/#{1,6}\s+/g, '')
      .replace(/[*_`]/g, '')
      .replace(/\[([^\]]+)\]\(([^)]+)\)/g, '$1');

    const utterance = new SpeechSynthesisUtterance(cleanText);
    utterance.rate = 1.0;
    utterance.pitch = 1.0;

    const voices = synth.getVoices();
    const ngVoice = voices.find((v) => v.lang.includes('en-NG') || v.lang.includes('en-GB'));
    if (ngVoice) utterance.voice = ngVoice;

    utterance.onend = () => {
      setSpeakingMsgId(null);
      setSpeakingPaused(false);
    };
    utterance.onerror = () => {
      setSpeakingMsgId(null);
      setSpeakingPaused(false);
    };

    synth.speak(utterance);
  };

  const sendMessage = async (promptOverride?: string, quickAction?: string, overrideMode?: TutorMode) => {
    const cleanPrompt = (promptOverride ?? input).trim();
    if (!cleanPrompt && !attachedImage) {
      addToast('Ask Engi a question or attach a photo/working.', 'warning');
      return;
    }

    if (!firebaseUser) {
      addToast('Sign in to your NIGINE account to talk to Engi.', 'warning');
      navigate('/login');
      return;
    }

    const activeMode = overrideMode || mode;
    const now = new Date().toISOString();
    const sid = activeSessionId || `ts_${firebaseUser.uid.slice(0, 8)}_${Date.now()}`;
    if (!activeSessionId) setActiveSessionId(sid);

    const userMsg: TutorMessage = {
      id: `m_u_${Date.now()}`,
      role: 'user',
      content: cleanPrompt + (attachedImage ? ` [Attached Photo: ${attachedImage.name}]` : ''),
      mode: activeMode,
      createdAt: now,
    };

    const assistantMsgId = `m_a_${Date.now() + 1}`;
    const placeholderAssistant: TutorMessage = {
      id: assistantMsgId,
      role: 'assistant',
      content: '',
      mode: activeMode,
      createdAt: now,
    };

    const priorHistory = messages.slice(-8).map((m) => ({
      role: m.role,
      content: m.content,
    }));

    const nextMessages = [...messages, userMsg, placeholderAssistant];
    setMessages(nextMessages);
    setInput('');
    const currentImg = attachedImage;
    setAttachedImage(null);
    setIsStreaming(true);

    const controller = new AbortController();
    abortRef.current = controller;

    let accumulated = '';
    try {
      await apiStream(
        'tutor',
        {
          message: cleanPrompt,
          history: priorHistory,
          quickAction: quickAction || '',
          fileBase64: currentImg?.base64 || '',
          mimeType: currentImg?.mimeType || '',
          context: {
            department,
            level,
            university,
            mode: activeMode,
          },
        },
        (delta) => {
          accumulated += delta;
          setMessages((prev) =>
            prev.map((m) => (m.id === assistantMsgId ? { ...m, content: accumulated } : m))
          );
        },
        controller.signal
      );

      const finalMessages = nextMessages.map((m) =>
        m.id === assistantMsgId
          ? { ...m, content: accumulated || 'Engi could not generate a response. Please try again.' }
          : m
      );
      setMessages(finalMessages);
      await persistSession(sid, finalMessages, cleanPrompt || 'Photo calculation check');

      await recordStudyActivity({
        uid: firebaseUser.uid,
        currentStreak: userPrivate?.streakCount,
        lastStudyDate: userPrivate?.lastStudyDate,
        currentQuestions: userPrivate?.totalQuestionsAnswered,
        currentCorrect: userPrivate?.totalCorrectAnswers,
      });
    } catch (err: unknown) {
      if ((err as Error)?.name === 'AbortError') {
        const partial = nextMessages.map((m) =>
          m.id === assistantMsgId ? { ...m, content: accumulated || '_Stopped._' } : m
        );
        setMessages(partial);
        if (accumulated) await persistSession(sid, partial, cleanPrompt || 'Photo check');
      } else {
        const errMsg = err instanceof Error ? err.message : 'Unable to reach Engi right now.';
        addToast(errMsg, 'error');
        setMessages((prev) =>
          prev.map((m) =>
            m.id === assistantMsgId
              ? { ...m, content: `**Error:** ${errMsg}` }
              : m
          )
        );
      }
    } finally {
      setIsStreaming(false);
      abortRef.current = null;
    }
  };

  const handleSaveToNotes = async (msg: TutorMessage) => {
    if (!firebaseUser) {
      addToast('Sign in to save study notes.', 'warning');
      return;
    }
    const now = new Date().toISOString();
    const noteId = `note_tutor_${Date.now()}`;
    const heading =
      messages.find((m) => m.role === 'user')?.content.slice(0, 75) || `${courseCode} Study Explanation`;
    try {
      await setDoc(doc(db, 'notes', noteId), {
        uid: firebaseUser.uid,
        title: `${courseCode.toUpperCase()} — ${heading}`,
        courseCode: courseCode.toUpperCase() || 'GENERAL',
        fileType: 'tutor_saved',
        summary: msg.content.slice(0, 260),
        sections: [
          {
            heading: 'Saved Engi Explanation',
            explanation: msg.content,
            sourceRef: 'Engi Tutor Chat',
          },
        ],
        glossary: [],
        formulas: [],
        examQuestions: [],
        flashcards: [],
        rawTextExcerpt: msg.content.slice(0, 10000),
        createdAt: now,
        updatedAt: now,
      });
      addToast('Saved to your Study Notes library.', 'success');
    } catch {
      addToast('Could not save note right now.', 'error');
    }
  };

  const handleShareToCommunity = async (msg: TutorMessage) => {
    if (!firebaseUser || !profile) {
      addToast('Complete your student profile to share to the Community.', 'warning');
      return;
    }
    const cleanSnippet = msg.content.replace(/```[\s\S]*?```/g, '[diagram/code]').replace(/\s+/g, ' ').trim();
    const courseTag = courseCode.replace(/[^a-zA-Z0-9]/g, '').toUpperCase() || 'Engineering';
    const postText = `Studied ${courseCode.toUpperCase()} with Engi today:\n\n"${cleanSnippet.slice(0, 340)}${cleanSnippet.length > 340 ? '...' : ''}"\n\n#${courseTag} #EngiStudy`;
    const now = new Date().toISOString();
    try {
      await addDoc(collection(db, 'posts'), {
        authorId: firebaseUser.uid,
        authorName: profile.fullName,
        authorUsername: profile.username,
        authorAvatar: profile.avatarUrl || '',
        authorUniversity: profile.universityShort || profile.university,
        authorDiscipline: profile.discipline,
        authorVerified: profile.verifiedStudent,
        content: postText.slice(0, 495),
        hashtags: [courseTag.toLowerCase(), 'engistudy'],
        mentions: [],
        images: [],
        starsCount: 0,
        repliesCount: 0,
        repostsCount: 0,
        visibility: 'public',
        createdAt: now,
      });
      addToast('Shared study takeaway to Community feed.', 'success');
    } catch {
      addToast('Could not publish to Community.', 'error');
    }
  };

  const handleSubmitReport = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firebaseUser || !reportingMsg || reportReason.trim().length < 4) return;
    setSubmittingReport(true);
    try {
      await addDoc(collection(db, 'reports'), {
        reporterUid: firebaseUser.uid,
        targetType: 'tutor_answer',
        targetId: `${activeSessionId || 'unsaved'}_${reportingMsg.id}`,
        reason: `[${courseCode}] ${reportReason.trim()}`.slice(0, 480),
        status: 'open',
        createdAt: new Date().toISOString(),
      });
      addToast('Thanks — accuracy report sent to NIGINE reviewers.', 'success');
      setReportingMsg(null);
      setReportReason('');
    } catch {
      addToast('Could not send report.', 'error');
    } finally {
      setSubmittingReport(false);
    }
  };

  const quizTopicFromChat = () => {
    const lastUser = [...messages].reverse().find((m) => m.role === 'user');
    const topic = (lastUser?.content || courseCode || 'Engineering Fundamentals').slice(0, 120);
    navigate(`/cbt?course=${encodeURIComponent(courseCode)}&topic=${encodeURIComponent(topic)}&autogen=1`);
  };

  return (
    <div className="min-h-screen pt-20 pb-24 lg:pb-8 bg-paper-50 dark:bg-ink-950">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        {/* Header Bar */}
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 pb-5 border-b border-ink-900/10 dark:border-paper-100/10">
          <div>
            <div className="flex items-center gap-2 text-xs font-mono uppercase tracking-wider text-signal-600 dark:text-signal-400">
              <Bot className="w-4 h-4" />
              <span>Engi AI Tutor · Voice, Vision &amp; Verified SI Units</span>
            </div>
            <h1 className="text-2xl sm:text-3xl font-display font-bold text-ink-900 dark:text-paper-50 mt-1">
              Ask any engineering topic
            </h1>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setVoiceModeOpen(true)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg bg-signal-500/10 text-signal-600 dark:text-signal-400 border border-signal-500/30 hover:bg-signal-500 hover:text-white transition-colors"
            >
              <Volume2 className="w-3.5 h-3.5" />
              <span>Voice Mode Orb</span>
            </button>
            <button
              type="button"
              onClick={() => setShowContextPanel((v) => !v)}
              className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium rounded-lg border border-ink-900/15 dark:border-paper-100/15 bg-white dark:bg-ink-900 text-ink-800 dark:text-paper-200 hover:border-signal-500 transition-colors"
            >
              <SlidersHorizontal className="w-3.5 h-3.5 text-signal-500" />
              <span>{department.split(' ')[0]} · {level} · {courseCode}</span>
            </button>
            <button
              type="button"
              onClick={startNewSession}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg bg-ink-900 dark:bg-paper-100 text-paper-50 dark:text-ink-950 hover:bg-signal-600 dark:hover:bg-signal-500 dark:hover:text-white transition-colors"
            >
              <MessageSquarePlus className="w-3.5 h-3.5" />
              <span>New chat</span>
            </button>
          </div>
        </div>

        {/* Collapsible Student Context Panel */}
        {showContextPanel && (
          <div className="mt-4 p-4 rounded-xl border border-ink-900/15 dark:border-paper-100/15 bg-white dark:bg-ink-900 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <div>
              <label className="block text-[11px] font-mono uppercase tracking-wider text-ink-500 dark:text-paper-400 mb-1">
                Department
              </label>
              <select
                value={department}
                onChange={(e) => setDepartment(e.target.value)}
                className="w-full px-3 py-2 text-sm rounded-lg border border-ink-900/15 dark:border-paper-100/15 bg-paper-50 dark:bg-ink-950 text-ink-900 dark:text-paper-100"
              >
                {ENGINEERING_DISCIPLINES.map((d) => (
                  <option key={d} value={d}>
                    {d}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-[11px] font-mono uppercase tracking-wider text-ink-500 dark:text-paper-400 mb-1">
                Level
              </label>
              <select
                value={level}
                onChange={(e) => setLevel(e.target.value)}
                className="w-full px-3 py-2 text-sm rounded-lg border border-ink-900/15 dark:border-paper-100/15 bg-paper-50 dark:bg-ink-950 text-ink-900 dark:text-paper-100"
              >
                {ENGINEERING_LEVELS.map((l) => (
                  <option key={l} value={l}>
                    {l}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-[11px] font-mono uppercase tracking-wider text-ink-500 dark:text-paper-400 mb-1">
                Course Code
              </label>
              <input
                type="text"
                value={courseCode}
                onChange={(e) => setCourseCode(e.target.value.toUpperCase())}
                placeholder="e.g. MEE 203"
                className="w-full px-3 py-2 text-sm rounded-lg border border-ink-900/15 dark:border-paper-100/15 bg-paper-50 dark:bg-ink-950 text-ink-900 dark:text-paper-100 font-mono"
              />
            </div>
            <div>
              <label className="block text-[11px] font-mono uppercase tracking-wider text-ink-500 dark:text-paper-400 mb-1">
                University / Poly
              </label>
              <input
                type="text"
                value={university}
                onChange={(e) => setUniversity(e.target.value)}
                placeholder="e.g. UNILAG, FUTA, OAU"
                className="w-full px-3 py-2 text-sm rounded-lg border border-ink-900/15 dark:border-paper-100/15 bg-paper-50 dark:bg-ink-950 text-ink-900 dark:text-paper-100"
              />
            </div>
          </div>
        )}

        {/* Mode Selector */}
        <div className="mt-4 grid grid-cols-2 lg:grid-cols-6 gap-2">
          {MODE_OPTIONS.map((m) => {
            const active = mode === m.id;
            return (
              <button
                key={m.id}
                type="button"
                onClick={() => setMode(m.id)}
                className={`text-left p-2.5 rounded-xl border transition-all ${
                  active
                    ? 'border-signal-500 bg-signal-500/10 text-ink-900 dark:text-paper-50'
                    : 'border-ink-900/10 dark:border-paper-100/10 bg-white dark:bg-ink-900/60 text-ink-700 dark:text-paper-300 hover:border-ink-900/25 dark:hover:border-paper-100/25'
                }`}
              >
                <div className="flex items-center gap-1.5 text-xs font-semibold">
                  <span className={active ? 'text-signal-600 dark:text-signal-400' : 'text-ink-500'}>
                    {m.icon}
                  </span>
                  <span>{m.label}</span>
                </div>
                <p className="text-[10px] text-ink-500 dark:text-paper-400 mt-1 line-clamp-1">
                  {m.hint}
                </p>
              </button>
            );
          })}
        </div>

        {/* Main Workspace Grid */}
        <div className="mt-5 grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          {/* Saved Chats Sidebar */}
          <aside className="lg:col-span-3 rounded-xl border border-ink-900/10 dark:border-paper-100/10 bg-white dark:bg-ink-900 p-3.5 order-2 lg:order-1">
            <div className="flex items-center justify-between mb-2.5">
              <h2 className="text-xs font-mono uppercase tracking-wider text-ink-500 dark:text-paper-400">
                Saved Chats ({sessions.length})
              </h2>
              <Link
                to="/courses"
                className="text-[11px] font-medium text-signal-600 dark:text-signal-400 hover:underline"
              >
                Courses
              </Link>
            </div>

            <div className="relative mb-2.5">
              <Search className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-ink-400" />
              <input
                type="text"
                value={sessionSearch}
                onChange={(e) => setSessionSearch(e.target.value)}
                placeholder="Search by topic or course..."
                className="w-full pl-8 pr-3 py-1.5 text-xs rounded-lg border border-ink-900/15 dark:border-paper-100/15 bg-paper-50 dark:bg-ink-950 text-ink-900 dark:text-paper-100"
              />
            </div>

            {uniqueCourses.length > 0 && (
              <div className="flex flex-wrap gap-1 mb-3">
                <button
                  type="button"
                  onClick={() => setCourseFilter('ALL')}
                  className={`px-2 py-0.5 text-[10px] font-mono rounded ${
                    courseFilter === 'ALL'
                      ? 'bg-ink-900 text-paper-50 dark:bg-paper-100 dark:text-ink-950'
                      : 'bg-ink-900/5 dark:bg-paper-100/5 text-ink-600 dark:text-paper-400'
                  }`}
                >
                  ALL
                </button>
                {uniqueCourses.map((c) => (
                  <button
                    key={c}
                    type="button"
                    onClick={() => setCourseFilter(c)}
                    className={`px-2 py-0.5 text-[10px] font-mono rounded ${
                      courseFilter === c
                        ? 'bg-signal-500 text-white'
                        : 'bg-ink-900/5 dark:bg-paper-100/5 text-ink-600 dark:text-paper-400'
                    }`}
                  >
                    {c}
                  </button>
                ))}
              </div>
            )}

            <div className="space-y-1.5 max-h-[380px] overflow-y-auto pr-1">
              {!firebaseUser ? (
                <div className="p-3 rounded-lg bg-paper-100/70 dark:bg-ink-950 text-xs text-ink-600 dark:text-paper-400">
                  <Link to="/login" className="font-semibold text-signal-600 dark:text-signal-400 hover:underline">
                    Sign in
                  </Link>{' '}
                  to sync your Engi study history across devices.
                </div>
              ) : filteredSessions.length === 0 ? (
                <p className="text-xs text-ink-500 dark:text-paper-400 py-4 text-center">
                  No saved chats yet. Ask Engi anything to start.
                </p>
              ) : (
                filteredSessions.map((s) => (
                  <div
                    key={s.id}
                    onClick={() => openSession(s)}
                    className={`group flex items-start justify-between gap-2 p-2.5 rounded-lg cursor-pointer transition-colors ${
                      activeSessionId === s.id
                        ? 'bg-signal-500/10 border border-signal-500/30'
                        : 'hover:bg-ink-900/5 dark:hover:bg-paper-100/5 border border-transparent'
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="text-[10px] font-mono text-signal-600 dark:text-signal-400">
                        {s.courseCode || 'GENERAL'}
                      </div>
                      <p className="text-xs font-medium text-ink-900 dark:text-paper-100 truncate">
                        {s.title}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={(e) => handleDeleteSession(s.id, e)}
                      title="Delete chat"
                      className="opacity-0 group-hover:opacity-100 p-1 text-ink-400 hover:text-red-500 transition-opacity"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))
              )}
            </div>
          </aside>

          {/* Chat Thread Column */}
          <section className="lg:col-span-9 flex flex-col rounded-2xl border border-ink-900/10 dark:border-paper-100/10 bg-white dark:bg-ink-900 min-h-[62vh] order-1 lg:order-2 overflow-hidden">
            {/* Messages Area */}
            <div className="flex-1 p-4 sm:p-6 space-y-6 overflow-y-auto max-h-[68vh]">
              {messages.length === 0 ? (
                <div className="py-6 sm:py-10 max-w-2xl mx-auto">
                  <div className="w-11 h-11 rounded-xl bg-signal-500/15 text-signal-600 dark:text-signal-400 flex items-center justify-center mb-4">
                    <GraduationCap className="w-6 h-6" />
                  </div>
                  <h2 className="text-xl font-display font-bold text-ink-900 dark:text-paper-50">
                    Hi {profile?.fullName?.split(' ')[0] || 'Engineer'}, what are we tackling today?
                  </h2>
                  <p className="text-sm text-ink-600 dark:text-paper-300 mt-1.5">
                    Engi renders KaTeX equations, shows SI units at every step, analyzes uploaded calculation photos, and speaks answers aloud with voice synthesis.
                  </p>

                  {!firebaseUser && (
                    <div className="mt-4 p-3.5 rounded-xl border border-amber-500/30 bg-amber-500/10 text-xs text-ink-800 dark:text-paper-200 flex items-center justify-between gap-3">
                      <span>Sign in with your verified NIGINE account to ask Engi and save sessions.</span>
                      <Link
                        to="/login"
                        className="shrink-0 px-3 py-1.5 rounded-lg bg-signal-500 text-white font-semibold hover:bg-signal-600"
                      >
                        Sign in
                      </Link>
                    </div>
                  )}

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 mt-6">
                    {STARTER_PROMPTS.map((sp) => (
                      <button
                        key={sp.course}
                        type="button"
                        onClick={() => {
                          setCourseCode(sp.course);
                          sendMessage(sp.text);
                        }}
                        className="text-left p-3.5 rounded-xl border border-ink-900/10 dark:border-paper-100/10 bg-paper-50 dark:bg-ink-950/70 hover:border-signal-500 transition-colors group"
                      >
                        <div className="flex items-center justify-between text-[11px] font-mono text-signal-600 dark:text-signal-400 mb-1">
                          <span>{sp.course}</span>
                          <ChevronRight className="w-3.5 h-3.5 group-hover:translate-x-0.5 transition-transform" />
                        </div>
                        <p className="text-xs text-ink-700 dark:text-paper-200 leading-relaxed">
                          {sp.text}
                        </p>
                      </button>
                    ))}
                  </div>
                </div>
              ) : (
                messages.map((msg, index) => {
                  const isLastAssistant =
                    msg.role === 'assistant' && index === messages.length - 1;
                  const isSpeaking = speakingMsgId === msg.id;
                  return (
                    <div
                      key={msg.id}
                      className={`flex flex-col ${
                        msg.role === 'user' ? 'items-end' : 'items-start'
                      }`}
                    >
                      <div
                        className={`max-w-[92%] sm:max-w-[85%] rounded-2xl px-4 py-3.5 ${
                          msg.role === 'user'
                            ? 'bg-ink-900 dark:bg-paper-100 text-paper-50 dark:text-ink-950'
                            : 'bg-paper-50 dark:bg-ink-950/90 border border-ink-900/10 dark:border-paper-100/10 w-full'
                        }`}
                      >
                        {msg.role === 'assistant' && (
                          <div className="flex items-center justify-between gap-2 pb-2 mb-2 border-b border-ink-900/10 dark:border-paper-100/10 text-[11px] font-mono text-ink-500 dark:text-paper-400">
                            <span className="inline-flex items-center gap-1.5 text-signal-600 dark:text-signal-400 font-semibold">
                              <Sparkles className="w-3.5 h-3.5" />
                              Engi · {MODE_OPTIONS.find((m) => m.id === msg.mode)?.label || 'Tutor'}
                            </span>
                            <div className="flex items-center gap-2">
                              <button
                                type="button"
                                onClick={() => handleTextToSpeech(msg)}
                                className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-semibold transition-colors ${
                                  isSpeaking
                                    ? 'bg-signal-500 text-white'
                                    : 'bg-signal-500/10 text-signal-600 dark:text-signal-400 hover:bg-signal-500 hover:text-white'
                                }`}
                              >
                                {isSpeaking && !speakingPaused ? (
                                  <>
                                    <Pause className="w-3 h-3" /> Pause
                                  </>
                                ) : (
                                  <>
                                    <Volume2 className="w-3 h-3" /> Read aloud
                                  </>
                                )}
                              </button>
                              <span>{courseCode}</span>
                            </div>
                          </div>
                        )}

                        {msg.role === 'user' ? (
                          <p className="text-sm whitespace-pre-wrap leading-relaxed">{msg.content}</p>
                        ) : msg.content ? (
                          <RichMathContent content={msg.content} />
                        ) : (
                          <div className="flex items-center gap-2 text-xs text-ink-500 dark:text-paper-400 py-1">
                            <Loader2 className="w-3.5 h-3.5 animate-spin text-signal-500" />
                            <span>Working through the steps...</span>
                          </div>
                        )}
                      </div>

                      {/* Follow-up Action Bar under assistant messages */}
                      {msg.role === 'assistant' && msg.content && !(isLastAssistant && isStreaming) && (
                        <div className="flex flex-wrap items-center gap-1.5 mt-2.5">
                          <button
                            type="button"
                            onClick={() =>
                              sendMessage(
                                'Re-explain that last answer much simpler.',
                                'Re-explain from basics in baby steps, defining every term and symbol.',
                                'new'
                              )
                            }
                            className="px-2.5 py-1 text-xs font-medium rounded-lg border border-ink-900/15 dark:border-paper-100/15 text-ink-700 dark:text-paper-200 hover:border-signal-500 hover:text-signal-600 transition-colors"
                          >
                            Simpler
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              sendMessage(
                                'Go deeper on the last explanation with full derivation.',
                                'Provide full mathematical derivation, boundary assumptions, and engineering edge cases.',
                                'deep'
                              )
                            }
                            className="px-2.5 py-1 text-xs font-medium rounded-lg border border-ink-900/15 dark:border-paper-100/15 text-ink-700 dark:text-paper-200 hover:border-signal-500 hover:text-signal-600 transition-colors"
                          >
                            Go deeper
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              sendMessage(
                                'Give me a worked Nigerian engineering numerical example for this.',
                                'Give a complete step-by-step numerical example anchored in Nigerian engineering practice with SI units at every line.',
                                'reallife'
                              )
                            }
                            className="px-2.5 py-1 text-xs font-medium rounded-lg border border-ink-900/15 dark:border-paper-100/15 text-ink-700 dark:text-paper-200 hover:border-signal-500 hover:text-signal-600 transition-colors"
                          >
                            Give me an example
                          </button>
                          <button
                            type="button"
                            onClick={quizTopicFromChat}
                            className="px-2.5 py-1 text-xs font-semibold rounded-lg bg-signal-500/10 text-signal-600 dark:text-signal-400 hover:bg-signal-500 hover:text-white transition-colors"
                          >
                            Quiz me on this
                          </button>
                          <button
                            type="button"
                            onClick={() => handleSaveToNotes(msg)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium rounded-lg border border-ink-900/15 dark:border-paper-100/15 text-ink-700 dark:text-paper-200 hover:border-signal-500 transition-colors"
                          >
                            <BookmarkPlus className="w-3 h-3" />
                            Save to notes
                          </button>
                          <button
                            type="button"
                            onClick={() => handleShareToCommunity(msg)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium rounded-lg border border-ink-900/15 dark:border-paper-100/15 text-ink-700 dark:text-paper-200 hover:border-signal-500 transition-colors"
                          >
                            <Share2 className="w-3 h-3" />
                            Share
                          </button>
                          <button
                            type="button"
                            onClick={() => setReportingMsg(msg)}
                            className="inline-flex items-center gap-1 px-2 py-1 text-xs text-ink-500 hover:text-red-500 transition-colors"
                            title="Report a wrong answer"
                          >
                            <Flag className="w-3 h-3" />
                            Report wrong answer
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })
              )}
              <div ref={bottomRef} />
            </div>

            {/* Attached Photo Preview Banner */}
            {attachedImage && (
              <div className="px-4 py-2 bg-signal-500/10 border-t border-ink-900/10 dark:border-paper-100/10 flex items-center justify-between gap-3 text-xs">
                <div className="flex items-center gap-2 truncate text-ink-900 dark:text-paper-100">
                  <FileImage className="w-4 h-4 text-signal-500 shrink-0" />
                  <span className="font-mono truncate">{attachedImage.name}</span>
                  <span className="text-ink-500">attached for Engi vision review</span>
                </div>
                <button
                  type="button"
                  onClick={() => setAttachedImage(null)}
                  className="p-1 rounded-md text-ink-500 hover:text-red-500"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            )}

            {/* Prompt Input Footer */}
            <form
              onSubmit={(e) => {
                e.preventDefault();
                sendMessage(input);
              }}
              className="p-3 sm:p-4 border-t border-ink-900/10 dark:border-paper-100/10 bg-paper-50/70 dark:bg-ink-950/60"
            >
              <div className="flex items-end gap-2">
                <div className="flex-1 flex items-end gap-1.5 rounded-xl border border-ink-900/15 dark:border-paper-100/15 bg-white dark:bg-ink-900 px-3 py-2">
                  <textarea
                    rows={2}
                    value={input}
                    onChange={(e) => setInput(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' && !e.shiftKey) {
                        e.preventDefault();
                        sendMessage(input);
                      }
                    }}
                    placeholder={`Ask Engi about ${courseCode || 'any engineering topic'} or paste working...`}
                    className="flex-1 resize-none bg-transparent text-sm text-ink-900 dark:text-paper-50 focus:outline-none"
                  />
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={handleImageAttach}
                  />
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    title="Attach photo of problem or calculation"
                    className="p-2 rounded-lg text-ink-500 hover:text-signal-600 dark:hover:text-signal-400 transition-colors"
                  >
                    <FileImage className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={toggleSpeechRecognition}
                    title="Speak your question (Voice input)"
                    className={`p-2 rounded-lg transition-colors ${
                      isRecording ? 'bg-red-500 text-white animate-pulse' : 'text-ink-500 hover:text-signal-600 dark:hover:text-signal-400'
                    }`}
                  >
                    {isRecording ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
                  </button>
                </div>

                {isStreaming ? (
                  <button
                    type="button"
                    onClick={() => abortRef.current?.abort()}
                    className="shrink-0 h-11 px-4 rounded-xl bg-red-600 text-white text-xs font-semibold inline-flex items-center gap-1.5 hover:bg-red-700"
                  >
                    <Square className="w-3.5 h-3.5 fill-current" />
                    Stop
                  </button>
                ) : (
                  <button
                    type="submit"
                    disabled={!input.trim() && !attachedImage}
                    className="shrink-0 h-11 px-4 rounded-xl bg-signal-500 text-white text-xs font-semibold inline-flex items-center gap-1.5 hover:bg-signal-600 disabled:opacity-40 transition-colors"
                  >
                    <Send className="w-3.5 h-3.5" />
                    Ask Engi
                  </button>
                )}
              </div>
              <p className="mt-2 text-[11px] text-ink-500 dark:text-paper-400">
                Always cross-check safety-critical design numbers against official BS/IEC/COREN codes and your lecturer’s handout.
              </p>
            </form>
          </section>
        </div>
      </div>

      {/* Voice Mode Hands-Free Orb Modal */}
      {voiceModeOpen && (
        <div className="fixed inset-0 z-[110] bg-ink-950/85 backdrop-blur-md flex flex-col items-center justify-center p-6 text-center text-white">
          <button
            type="button"
            onClick={() => setVoiceModeOpen(false)}
            className="absolute top-6 right-6 p-2 rounded-full bg-white/10 hover:bg-white/20 text-white"
          >
            <X className="w-5 h-5" />
          </button>

          <div className="max-w-md w-full space-y-8">
            <div className="space-y-2">
              <span className="font-mono text-xs uppercase tracking-[0.2em] text-signal-400">
                Engi Voice Mode · Hands-Free
              </span>
              <h2 className="text-2xl font-display font-bold">Ask Engi out loud</h2>
              <p className="text-xs text-slate-300">
                Click the microphone to speak your engineering question. Engi will explain step by step.
              </p>
            </div>

            {/* Pulsing Orb */}
            <div className="relative w-36 h-36 mx-auto flex items-center justify-center">
              <div className="absolute inset-0 rounded-full bg-signal-500/30 animate-ping" />
              <div className="absolute -inset-4 rounded-full bg-signal-600/20 animate-pulse" />
              <div className="relative w-28 h-28 rounded-full bg-gradient-to-tr from-signal-600 to-amber-500 shadow-2xl flex items-center justify-center text-white">
                <Mic className="w-10 h-10 animate-bounce" />
              </div>
            </div>

            <div className="space-y-3">
              <button
                type="button"
                onClick={toggleSpeechRecognition}
                className={`w-full py-3.5 px-6 rounded-xl font-semibold text-sm shadow-lg transition-all ${
                  isRecording
                    ? 'bg-red-600 hover:bg-red-700 text-white animate-pulse'
                    : 'bg-signal-500 hover:bg-signal-600 text-white'
                }`}
              >
                {isRecording ? 'Listening... Speak now' : 'Tap to Speak (Mic)'}
              </button>
              <button
                type="button"
                onClick={() => setVoiceModeOpen(false)}
                className="text-xs text-slate-400 hover:text-white"
              >
                Return to chat workspace
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Report Wrong Answer Modal */}
      {reportingMsg && (
        <div className="fixed inset-0 z-50 bg-ink-950/70 backdrop-blur-sm flex items-center justify-center p-4">
          <form
            onSubmit={handleSubmitReport}
            className="w-full max-w-md rounded-2xl bg-white dark:bg-ink-900 border border-ink-900/15 dark:border-paper-100/15 p-5 shadow-2xl"
          >
            <div className="flex items-center gap-2 text-amber-600 dark:text-amber-400 font-semibold text-sm">
              <AlertTriangle className="w-4 h-4" />
              <span>Report a wrong or unclear answer</span>
            </div>
            <p className="text-xs text-ink-600 dark:text-paper-300 mt-1.5">
              Tell us what formula, unit, or reasoning looked off so we can fix it.
            </p>
            <textarea
              required
              minLength={4}
              rows={3}
              value={reportReason}
              onChange={(e) => setReportReason(e.target.value)}
              placeholder="e.g. Sign convention in bending moment diagram was flipped at step 3..."
              className="w-full mt-3 rounded-xl border border-ink-900/15 dark:border-paper-100/15 bg-paper-50 dark:bg-ink-950 px-3 py-2 text-sm text-ink-900 dark:text-paper-100"
            />
            <div className="flex justify-end gap-2 mt-4">
              <button
                type="button"
                onClick={() => {
                  setReportingMsg(null);
                  setReportReason('');
                }}
                className="px-3.5 py-2 text-xs font-medium rounded-lg border border-ink-900/15 dark:border-paper-100/15 text-ink-700 dark:text-paper-300"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={submittingReport}
                className="px-4 py-2 text-xs font-semibold rounded-lg bg-signal-500 text-white hover:bg-signal-600 disabled:opacity-50"
              >
                {submittingReport ? 'Sending...' : 'Submit report'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}

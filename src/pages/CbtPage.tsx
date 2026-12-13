import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import {
  addDoc,
  collection,
  doc,
  onSnapshot,
  orderBy,
  query,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import {
  AlertCircle,
  Award,
  BarChart3,
  BookOpen,
  Calendar,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Flag,
  Flame,
  Loader2,
  Play,
  Plus,
  RotateCcw,
  Share2,
  Sparkles,
  Target,
  XCircle,
  Zap,
} from 'lucide-react';
import { db } from '../lib/firebase';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { apiPost } from '../lib/api';
import {
  getEffectiveDisplayStreak,
  readLocalStreak,
  recordStudyActivity,
} from '../lib/streakUtils';
import { RichMathContent } from '../components/ui/RichMathContent';
import { STARTER_CBT_SETS } from '../data/learningSeedData';
import { ENGINEERING_DISCIPLINES, ENGINEERING_LEVELS } from '../data/universities';
import { CbtAttempt, CbtQuestion, CbtQuestionType, CbtSet } from '../types';

type ViewStage = 'lobby' | 'exam' | 'results';

interface AiCbtResponse {
  questions: {
    type: string;
    question: string;
    options: string[];
    correctAnswer: string;
    unit?: string;
    explanation: string;
    wrongOptionNotes?: string[];
    topic: string;
    difficulty: string;
  }[];
}

const LOCAL_ATTEMPTS_KEY = 'nigine_cbt_attempts_v1';
const LOCAL_EXAM_PLAN_KEY = 'nigine_exam_plan_v1';

function isAnswerCorrect(q: CbtQuestion, userAnswer: string): boolean {
  const cleanUser = (userAnswer || '').trim();
  const cleanCorrect = (q.correctAnswer || '').trim();
  if (!cleanUser) return false;

  if (q.type === 'numerical') {
    const uNum = parseFloat(cleanUser.replace(/[^0-9eE.+-]/g, ''));
    const cNum = parseFloat(cleanCorrect.replace(/[^0-9eE.+-]/g, ''));
    if (Number.isNaN(uNum) || Number.isNaN(cNum)) {
      return cleanUser.toLowerCase() === cleanCorrect.toLowerCase();
    }
    if (cNum === 0) return Math.abs(uNum) < 0.01;
    // Allow 2.5% engineering rounding tolerance
    return Math.abs(uNum - cNum) / Math.abs(cNum) <= 0.025;
  }

  return cleanUser.toLowerCase() === cleanCorrect.toLowerCase();
}

function formatClock(totalSeconds: number): string {
  const safe = Math.max(0, totalSeconds);
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export default function CbtPage() {
  const { firebaseUser, profile, userPrivate } = useAuth();
  const { addToast } = useToast();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();

  const [stage, setStage] = useState<ViewStage>('lobby');
  const [liveSets, setLiveSets] = useState<CbtSet[]>([]);
  const [attempts, setAttempts] = useState<CbtAttempt[]>([]);

  // Streak & Exam Date Study Planner
  const [localStreak, setLocalStreak] = useState(() => readLocalStreak());
  const [examTitle, setExamTitle] = useState('');
  const [examDate, setExamDate] = useState('');
  const [savingPlan, setSavingPlan] = useState(false);

  // AI CBT Generator Controls
  const [genCourse, setGenCourse] = useState(searchParams.get('course') || 'GET 201');
  const [genTopic, setGenTopic] = useState(searchParams.get('topic') || '');
  const [genCount, setGenCount] = useState(5);
  const [genDifficulty, setGenDifficulty] = useState<'easy' | 'exam' | 'hard'>('exam');
  const [genTimeMinutes, setGenTimeMinutes] = useState(10);
  const [genMode, setGenMode] = useState<'practice' | 'exam'>('exam');
  const [genTypes, setGenTypes] = useState<string[]>(['mcq', 'tf', 'numerical']);
  const [noteSourceText, setNoteSourceText] = useState('');
  const [noteSourceTitle, setNoteSourceTitle] = useState('');
  const [generating, setGenerating] = useState(false);
  const [genProgressText, setGenProgressText] = useState('');

  // Student Custom Set Builder Modal
  const [showBuilder, setShowBuilder] = useState(false);
  const [builderTitle, setBuilderTitle] = useState('');
  const [builderCourse, setBuilderCourse] = useState('GET 201');
  const [builderDiscipline, setBuilderDiscipline] = useState(profile?.discipline || 'Mechanical Engineering');
  const [builderLevel, setBuilderLevel] = useState(profile?.level || '200L');
  const [builderTime, setBuilderTime] = useState(10);
  const [builderQuestions, setBuilderQuestions] = useState<CbtQuestion[]>([
    {
      id: 'bq_1',
      type: 'mcq',
      topic: 'General',
      difficulty: 'medium',
      question: '',
      options: ['', '', '', ''],
      correctAnswer: '',
      explanation: '',
    },
  ]);
  const [savingCustomSet, setSavingCustomSet] = useState(false);

  // Active Exam Runtime State
  const [activeSet, setActiveSet] = useState<CbtSet | null>(null);
  const [activeMode, setActiveMode] = useState<'practice' | 'exam'>('exam');
  const [currentIdx, setCurrentIdx] = useState(0);
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [checkedPracticeIds, setCheckedPracticeIds] = useState<Record<string, boolean>>({});
  const [flaggedIds, setFlaggedIds] = useState<Record<string, boolean>>({});
  const [secondsLeft, setSecondsLeft] = useState(0);
  const [startedAtMs, setStartedAtMs] = useState(0);
  const [showSubmitModal, setShowSubmitModal] = useState(false);

  // Results State
  const [lastAttempt, setLastAttempt] = useState<CbtAttempt | null>(null);
  const autoSubmittedRef = useRef(false);

  // Load saved exam planner
  useEffect(() => {
    if (userPrivate?.examDate) setExamDate(userPrivate.examDate);
    if (userPrivate?.examTitle) setExamTitle(userPrivate.examTitle);
    if (!userPrivate?.examDate) {
      try {
        const raw = localStorage.getItem(LOCAL_EXAM_PLAN_KEY);
        if (raw) {
          const parsed = JSON.parse(raw);
          if (parsed.examDate) setExamDate(parsed.examDate);
          if (parsed.examTitle) setExamTitle(parsed.examTitle);
        }
      } catch {
        // ignore
      }
    }
  }, [userPrivate]);

  // Load note source if coming from /notes
  useEffect(() => {
    if (searchParams.get('fromNote') === '1') {
      try {
        const raw = sessionStorage.getItem('nigine_cbt_from_note');
        if (raw) {
          const parsed = JSON.parse(raw);
          setNoteSourceText(parsed.sourceText || '');
          setNoteSourceTitle(parsed.title || 'Uploaded Note');
          if (parsed.courseCode) setGenCourse(parsed.courseCode);
          if (parsed.title) setGenTopic(parsed.title);
        }
      } catch {
        // ignore
      }
    }
  }, [searchParams]);

  // Subscribe to published CBT sets
  useEffect(() => {
    const q = query(collection(db, 'cbtSets'), where('status', '==', 'published'));
    const unsub = onSnapshot(
      q,
      (snap) => {
        setLiveSets(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<CbtSet, 'id'>) })));
      },
      () => {
        // stay on starter sets
      }
    );
    return unsub;
  }, []);

  // Subscribe to student's CBT attempts
  useEffect(() => {
    try {
      const cached = localStorage.getItem(LOCAL_ATTEMPTS_KEY);
      if (cached) setAttempts(JSON.parse(cached));
    } catch {
      // ignore
    }
    if (!firebaseUser) return;
    const q = query(
      collection(db, 'cbtAttempts'),
      where('uid', '==', firebaseUser.uid),
      orderBy('createdAt', 'desc')
    );
    const unsub = onSnapshot(
      q,
      (snap) => {
        const list = snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<CbtAttempt, 'id'>) }));
        setAttempts(list);
        try {
          localStorage.setItem(LOCAL_ATTEMPTS_KEY, JSON.stringify(list.slice(0, 30)));
        } catch {
          // ignore
        }
      },
      () => {
        // offline cache remains visible
      }
    );
    return unsub;
  }, [firebaseUser]);

  const allSets = useMemo(() => {
    const map = new Map<string, CbtSet>();
    STARTER_CBT_SETS.forEach((s) => map.set(s.id, s));
    liveSets.forEach((s) => map.set(s.id, s));
    return Array.from(map.values());
  }, [liveSets]);

  // Compute working daily streak & analytics
  const displayStreak = useMemo(() => {
    const remoteStreak = getEffectiveDisplayStreak(
      userPrivate?.streakCount ?? 0,
      userPrivate?.lastStudyDate ?? ''
    );
    const offlineStreak = getEffectiveDisplayStreak(
      localStreak.streakCount,
      localStreak.lastStudyDate
    );
    return Math.max(remoteStreak, offlineStreak);
  }, [userPrivate, localStreak]);

  const analytics = useMemo(() => {
    if (attempts.length === 0) {
      return { avgScore: 0, totalTests: 0, masteredTopics: [] as string[], weakTopics: [] as string[] };
    }
    const avgScore = Math.round(
      attempts.reduce((sum, a) => sum + a.scorePercent, 0) / attempts.length
    );
    const topicTotals: Record<string, { correct: number; total: number }> = {};
    attempts.forEach((a) => {
      Object.entries(a.topicBreakdown || {}).forEach(([topic, stats]) => {
        if (!topicTotals[topic]) topicTotals[topic] = { correct: 0, total: 0 };
        topicTotals[topic].correct += stats.correct;
        topicTotals[topic].total += stats.total;
      });
    });

    const masteredTopics: string[] = [];
    const weakTopics: string[] = [];
    Object.entries(topicTotals).forEach(([topic, stats]) => {
      const pct = stats.total > 0 ? (stats.correct / stats.total) * 100 : 0;
      if (pct >= 75) masteredTopics.push(topic);
      else if (pct < 65) weakTopics.push(topic);
    });

    return {
      avgScore,
      totalTests: attempts.length,
      masteredTopics: masteredTopics.slice(0, 6),
      weakTopics: weakTopics.slice(0, 6),
    };
  }, [attempts]);

  const daysUntilExam = useMemo(() => {
    if (!examDate) return null;
    const diff = new Date(examDate).getTime() - Date.now();
    return Math.ceil(diff / (1000 * 60 * 60 * 24));
  }, [examDate]);

  const startExamSet = useCallback(
    (set: CbtSet, mode: 'practice' | 'exam') => {
      autoSubmittedRef.current = false;
      setActiveSet(set);
      setActiveMode(mode);
      setCurrentIdx(0);
      setAnswers({});
      setCheckedPracticeIds({});
      setFlaggedIds({});
      setSecondsLeft(Math.max(1, set.timeLimitMinutes) * 60);
      setStartedAtMs(Date.now());
      setShowSubmitModal(false);
      setStage('exam');
      window.scrollTo({ top: 0, behavior: 'smooth' });
    },
    []
  );

  const finalizeExam = useCallback(
    async (wasAutoTimeout = false) => {
      if (!activeSet) return;
      const durationSeconds = Math.max(1, Math.round((Date.now() - startedAtMs) / 1000));
      let correctCount = 0;
      const topicBreakdown: Record<string, { correct: number; total: number }> = {};

      activeSet.questions.forEach((q) => {
        const userAns = answers[q.id] || '';
        const ok = isAnswerCorrect(q, userAns);
        if (ok) correctCount += 1;
        const topic = q.topic || activeSet.courseCode || 'General';
        if (!topicBreakdown[topic]) topicBreakdown[topic] = { correct: 0, total: 0 };
        topicBreakdown[topic].total += 1;
        if (ok) topicBreakdown[topic].correct += 1;
      });

      const totalQuestions = activeSet.questions.length;
      const scorePercent = Math.round((correctCount / Math.max(1, totalQuestions)) * 100);
      const weakTopics = Object.entries(topicBreakdown)
        .filter(([, s]) => s.correct / Math.max(1, s.total) < 0.7)
        .map(([t]) => t);

      const attemptObj: CbtAttempt = {
        id: `att_${Date.now()}`,
        uid: firebaseUser?.uid || 'guest',
        setId: activeSet.id,
        setTitle: activeSet.title,
        courseCode: activeSet.courseCode,
        mode: activeMode,
        scorePercent,
        correctCount,
        totalQuestions,
        durationSeconds,
        topicBreakdown,
        weakTopics,
        createdAt: new Date().toISOString(),
      };

      setLastAttempt(attemptObj);
      setShowSubmitModal(false);
      setStage('results');

      if (wasAutoTimeout) {
        addToast('Time is up — your CBT was automatically submitted.', 'warning');
      }

      // Persist attempt locally & to Firestore + update real daily streak!
      const updatedAttempts = [attemptObj, ...attempts].slice(0, 30);
      setAttempts(updatedAttempts);
      try {
        localStorage.setItem(LOCAL_ATTEMPTS_KEY, JSON.stringify(updatedAttempts));
      } catch {
        // ignore
      }

      const nextStreak = await recordStudyActivity({
        uid: firebaseUser ? firebaseUser.uid : undefined,
        currentStreak: userPrivate?.streakCount,
        lastStudyDate: userPrivate?.lastStudyDate,
        currentQuestions: userPrivate?.totalQuestionsAnswered,
        currentCorrect: userPrivate?.totalCorrectAnswers,
        addedQuestions: totalQuestions,
        addedCorrect: correctCount,
      });
      setLocalStreak(nextStreak);

      if (firebaseUser) {
        try {
          const { id, ...payload } = attemptObj;
          await setDoc(doc(db, 'cbtAttempts', id), payload);
        } catch {
          // non-blocking save
        }
      }
    },
    [activeSet, activeMode, answers, startedAtMs, firebaseUser, userPrivate, attempts, addToast]
  );

  // Countdown Timer with Auto-Submit at 00:00
  useEffect(() => {
    if (stage !== 'exam' || !activeSet) return;
    if (secondsLeft <= 0) {
      if (!autoSubmittedRef.current) {
        autoSubmittedRef.current = true;
        finalizeExam(true);
      }
      return;
    }
    const timer = window.setInterval(() => {
      setSecondsLeft((prev) => Math.max(0, prev - 1));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [stage, activeSet, secondsLeft, finalizeExam]);

  const handleGenerateAiCbt = async (overrideTopic?: string) => {
    if (!firebaseUser) {
      addToast('Sign in to your NIGINE account to generate AI CBT sets.', 'warning');
      navigate('/login');
      return;
    }
    const targetTopic = (overrideTopic ?? genTopic).trim() || `${genCourse} Core Exam Topics`;
    setGenerating(true);
    setGenProgressText('');
    try {
      const BATCH_SIZE = 10;
      const totalBatches = Math.ceil(genCount / BATCH_SIZE);
      const collected: AiCbtResponse['questions'] = [];
      const seenStems = new Set<string>();

      for (let b = 0; b < totalBatches; b++) {
        const remaining = genCount - collected.length;
        if (remaining <= 0) break;
        const batchCount = Math.min(BATCH_SIZE, remaining);
        setGenProgressText(
          totalBatches > 1
            ? `Generating batch ${b + 1} of ${totalBatches} (${collected.length}/${genCount} ready)...`
            : `Generating ${batchCount} validated questions...`
        );

        const res = await apiPost<AiCbtResponse>('cbt-generate', {
          course: genCourse.trim() || 'General Engineering',
          topic: targetTopic,
          count: batchCount,
          difficulty: genDifficulty,
          questionTypes: genTypes.length ? genTypes : ['mcq'],
          sourceText: noteSourceText || '',
          excludeQuestions: Array.from(seenStems).slice(0, 15),
        });

        for (const q of res.questions || []) {
          const stemKey = q.question.trim().toLowerCase().slice(0, 100);
          if (!seenStems.has(stemKey)) {
            seenStems.add(stemKey);
            collected.push(q);
          }
        }
      }

      const normalized: CbtQuestion[] = collected.slice(0, genCount).map((q, idx) => ({
        id: `aiq_${Date.now()}_${idx}`,
        type: (q.type === 'tf' ? 'true_false' : q.type) as CbtQuestionType,
        topic: q.topic || targetTopic,
        difficulty: q.difficulty === 'exam' ? 'medium' : (q.difficulty as 'easy' | 'medium' | 'hard'),
        question: q.question,
        options: q.options || [],
        correctAnswer: q.correctAnswer,
        unit: q.unit || '',
        explanation: q.explanation,
        wrongOptionNotes: Array.isArray(q.wrongOptionNotes) ? q.wrongOptionNotes.join(' ') : '',
      }));

      if (normalized.length === 0) {
        throw new Error('No validated questions were returned. Please try again.');
      }

      const generatedSet: CbtSet = {
        id: `ai_cbt_${Date.now()}`,
        title: noteSourceTitle
          ? `CBT from Note: ${noteSourceTitle}`
          : `${genCourse.toUpperCase()} — ${targetTopic.slice(0, 60)}`,
        courseCode: genCourse.trim().toUpperCase() || 'GENERAL',
        discipline: profile?.discipline || 'General Engineering',
        level: profile?.level || '200L',
        source: 'ai',
        difficulty: genDifficulty === 'exam' ? 'medium' : genDifficulty,
        timeLimitMinutes: genTimeMinutes,
        questions: normalized,
        createdBy: firebaseUser.uid,
        creatorName: 'Engi AI CBT Engine',
        status: 'published',
        createdAt: new Date().toISOString(),
      };

      startExamSet(generatedSet, genMode);
    } catch (err: unknown) {
      addToast(err instanceof Error ? err.message : 'The AI is busy, try again in a moment.', 'error');
    } finally {
      setGenerating(false);
      setGenProgressText('');
    }
  };

  const handleSaveExamPlan = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingPlan(true);
    try {
      localStorage.setItem(LOCAL_EXAM_PLAN_KEY, JSON.stringify({ examTitle, examDate }));
      if (firebaseUser) {
        await updateDoc(doc(db, 'users', firebaseUser.uid), {
          examTitle: examTitle.trim().slice(0, 90),
          examDate,
          updatedAt: new Date().toISOString(),
        });
      }
      addToast('Exam date study planner saved.', 'success');
    } catch {
      addToast('Saved locally on this device.', 'info');
    } finally {
      setSavingPlan(false);
    }
  };

  const handleSaveCustomSet = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firebaseUser) {
      addToast('Sign in to publish a CBT set.', 'warning');
      return;
    }
    const validQs = builderQuestions.filter(
      (q) => q.question.trim().length > 5 && q.correctAnswer.trim().length > 0
    );
    if (!builderTitle.trim() || validQs.length === 0) {
      addToast('Add a title and at least one complete question with an answer.', 'warning');
      return;
    }
    setSavingCustomSet(true);
    try {
      const setId = `cbt_stu_${firebaseUser.uid.slice(0, 6)}_${Date.now()}`;
      const newSet: Omit<CbtSet, 'id'> = {
        title: builderTitle.trim().slice(0, 120),
        courseCode: builderCourse.trim().toUpperCase() || 'GET 201',
        discipline: builderDiscipline,
        level: builderLevel,
        source: 'student',
        difficulty: 'mixed',
        timeLimitMinutes: Math.max(3, builderTime),
        questions: validQs.map((q, i) => ({
          ...q,
          id: `q_${i + 1}`,
          options:
            q.type === 'true_false'
              ? ['True', 'False']
              : q.type === 'mcq'
              ? q.options.map((o) => o.trim()).filter(Boolean)
              : [],
        })),
        createdBy: firebaseUser.uid,
        creatorName: profile?.fullName || 'Engineering Student',
        status: 'published',
        createdAt: new Date().toISOString(),
      };
      await setDoc(doc(db, 'cbtSets', setId), newSet);
      addToast('Student CBT set published to the practice bank!', 'success');
      setShowBuilder(false);
      setBuilderTitle('');
      setBuilderQuestions([
        {
          id: 'bq_1',
          type: 'mcq',
          topic: 'General',
          difficulty: 'medium',
          question: '',
          options: ['', '', '', ''],
          correctAnswer: '',
          explanation: '',
        },
      ]);
    } catch {
      addToast('Could not save CBT set.', 'error');
    } finally {
      setSavingCustomSet(false);
    }
  };

  const handleShareScoreToCommunity = async () => {
    if (!firebaseUser || !profile || !lastAttempt) {
      addToast('Sign in with your completed profile to post to the Community.', 'warning');
      return;
    }
    const tag = lastAttempt.courseCode.replace(/[^a-zA-Z0-9]/g, '').toUpperCase() || 'CBT';
    const postText = `Just completed ${lastAttempt.setTitle} on NIGINE CBT!\n\nScore: ${lastAttempt.scorePercent}% (${lastAttempt.correctCount}/${lastAttempt.totalQuestions}) · Study Streak: ${displayStreak} day${displayStreak === 1 ? '' : 's'}\n${
      lastAttempt.weakTopics.length > 0
        ? `Revisiting: ${lastAttempt.weakTopics.slice(0, 2).join(', ')}\n`
        : 'Cleared every topic cleanly!\n'
    }\n#${tag} #NigineCBT`;

    try {
      await addDoc(collection(db, 'posts'), {
        authorId: firebaseUser.uid,
        authorName: profile.fullName,
        authorUsername: profile.username,
        authorAvatar: profile.avatarUrl || '',
        authorUniversity: profile.universityShort || profile.university,
        authorDiscipline: profile.discipline,
        authorVerified: profile.verifiedStudent,
        content: postText.slice(0, 490),
        hashtags: [tag.toLowerCase(), 'niginecbt'],
        mentions: [],
        images: [],
        starsCount: 0,
        repliesCount: 0,
        repostsCount: 0,
        visibility: 'public',
        createdAt: new Date().toISOString(),
      });
      addToast('CBT score posted to the Community feed!', 'success');
    } catch {
      addToast('Could not publish score right now.', 'error');
    }
  };

  const toggleType = (t: string) => {
    setGenTypes((prev) =>
      prev.includes(t) ? (prev.length > 1 ? prev.filter((x) => x !== t) : prev) : [...prev, t]
    );
  };

  // ==================== RENDER: ACTIVE EXAM ====================
  if (stage === 'exam' && activeSet) {
    const q = activeSet.questions[currentIdx];
    const total = activeSet.questions.length;
    const answeredCount = activeSet.questions.filter((item) => Boolean(answers[item.id]?.trim())).length;
    const flaggedCount = Object.values(flaggedIds).filter(Boolean).length;
    const userVal = answers[q.id] || '';
    const isCheckedPractice = activeMode === 'practice' && checkedPracticeIds[q.id];
    const practiceCorrect = isCheckedPractice ? isAnswerCorrect(q, userVal) : false;

    return (
      <div className="min-h-screen pt-20 pb-24 lg:pb-10 bg-paper-50 dark:bg-ink-950">
        <div className="max-w-6xl mx-auto px-4 sm:px-6">
          {/* Exam Top Bar */}
          <div className="rounded-2xl border border-ink-900/15 dark:border-paper-100/15 bg-white dark:bg-ink-900 px-4 sm:px-6 py-4 flex flex-wrap items-center justify-between gap-3 sticky top-16 z-20 shadow-sm">
            <div>
              <div className="text-[11px] font-mono uppercase tracking-wider text-signal-600 dark:text-signal-400">
                {activeSet.courseCode} · {activeMode === 'exam' ? 'Timed Exam Mode' : 'Practice Mode (Instant Feedback)'}
              </div>
              <h1 className="text-base sm:text-lg font-display font-bold text-ink-900 dark:text-paper-50">
                {activeSet.title}
              </h1>
            </div>

            <div className="flex items-center gap-3">
              <div
                className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl font-mono text-sm font-bold border ${
                  secondsLeft <= 60
                    ? 'border-red-500 bg-red-500/10 text-red-600 dark:text-red-400 animate-pulse'
                    : 'border-ink-900/15 dark:border-paper-100/15 bg-paper-50 dark:bg-ink-950 text-ink-900 dark:text-paper-50'
                }`}
              >
                <Clock className="w-4 h-4" />
                <span>{formatClock(secondsLeft)}</span>
              </div>

              <button
                type="button"
                onClick={() => setShowSubmitModal(true)}
                className="px-4 py-2 rounded-xl bg-signal-500 text-white text-xs font-semibold hover:bg-signal-600"
              >
                Submit CBT
              </button>
            </div>
          </div>

          <div className="mt-5 grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
            {/* Active Question Card */}
            <div className="lg:col-span-8 rounded-2xl border border-ink-900/10 dark:border-paper-100/10 bg-white dark:bg-ink-900 p-5 sm:p-7">
              <div className="flex items-center justify-between gap-2 pb-4 border-b border-ink-900/10 dark:border-paper-100/10">
                <div className="flex items-center gap-2 text-xs font-mono text-ink-500 dark:text-paper-400">
                  <span className="font-bold text-ink-900 dark:text-paper-50">
                    Question {currentIdx + 1} of {total}
                  </span>
                  <span>· {q.topic}</span>
                </div>

                <button
                  type="button"
                  onClick={() =>
                    setFlaggedIds((prev) => ({ ...prev, [q.id]: !prev[q.id] }))
                  }
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors ${
                    flaggedIds[q.id]
                      ? 'border-amber-500 bg-amber-500/15 text-amber-700 dark:text-amber-300'
                      : 'border-ink-900/15 dark:border-paper-100/15 text-ink-600 dark:text-paper-300 hover:border-amber-500'
                  }`}
                >
                  <Flag className="w-3.5 h-3.5" />
                  {flaggedIds[q.id] ? 'Flagged' : 'Flag for review'}
                </button>
              </div>

              <div className="my-5">
                <RichMathContent content={q.question} className="text-base" />
              </div>

              {/* Answer Input by Question Type */}
              {(q.type === 'mcq' || q.type === 'true_false') && (
                <div className="space-y-2.5">
                  {(q.options.length ? q.options : ['True', 'False']).map((opt, idx) => {
                    const selected = userVal === opt;
                    const letter = String.fromCharCode(65 + idx);
                    return (
                      <button
                        key={opt}
                        type="button"
                        onClick={() => {
                          setAnswers((prev) => ({ ...prev, [q.id]: opt }));
                        }}
                        className={`w-full text-left p-3.5 rounded-xl border transition-all flex items-start gap-3 ${
                          selected
                            ? 'border-signal-500 bg-signal-500/10 text-ink-900 dark:text-paper-50'
                            : 'border-ink-900/15 dark:border-paper-100/15 hover:border-ink-900/35 dark:hover:border-paper-100/35 text-ink-800 dark:text-paper-200'
                        }`}
                      >
                        <span
                          className={`w-6 h-6 rounded-md text-xs font-mono font-bold flex items-center justify-center shrink-0 mt-0.5 ${
                            selected
                              ? 'bg-signal-500 text-white'
                              : 'bg-ink-900/10 dark:bg-paper-100/10 text-ink-700 dark:text-paper-300'
                          }`}
                        >
                          {letter}
                        </span>
                        <div className="flex-1">
                          <RichMathContent content={opt} className="text-sm" />
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}

              {(q.type === 'numerical' || q.type === 'short') && (
                <div className="mt-4">
                  <label className="block text-xs font-mono uppercase tracking-wider text-ink-500 dark:text-paper-400 mb-2">
                    {q.type === 'numerical' ? 'Enter numerical answer' : 'Enter concise engineering term'}
                  </label>
                  <div className="flex items-center gap-2 max-w-md">
                    <input
                      type="text"
                      value={userVal}
                      onChange={(e) => setAnswers((prev) => ({ ...prev, [q.id]: e.target.value }))}
                      placeholder={q.type === 'numerical' ? 'e.g. 196.2' : 'Type your answer...'}
                      className="flex-1 px-4 py-3 rounded-xl border border-ink-900/20 dark:border-paper-100/20 bg-paper-50 dark:bg-ink-950 text-sm font-mono text-ink-900 dark:text-paper-50"
                    />
                    {q.unit && (
                      <span className="px-3.5 py-3 rounded-xl bg-ink-900/10 dark:bg-paper-100/10 font-mono text-sm font-semibold text-ink-800 dark:text-paper-100">
                        {q.unit}
                      </span>
                    )}
                  </div>
                </div>
              )}

              {/* Practice Mode Instant Feedback */}
              {activeMode === 'practice' && (
                <div className="mt-5">
                  {!isCheckedPractice ? (
                    <button
                      type="button"
                      disabled={!userVal.trim()}
                      onClick={() => setCheckedPracticeIds((p) => ({ ...p, [q.id]: true }))}
                      className="px-4 py-2 rounded-lg bg-ink-900 dark:bg-paper-100 text-paper-50 dark:text-ink-950 text-xs font-semibold disabled:opacity-40"
                    >
                      Check answer now
                    </button>
                  ) : (
                    <div
                      className={`p-4 rounded-xl border ${
                        practiceCorrect
                          ? 'border-emerald-500/40 bg-emerald-500/10'
                          : 'border-red-500/40 bg-red-500/10'
                      }`}
                    >
                      <div className="flex items-center gap-2 text-sm font-bold mb-1.5">
                        {practiceCorrect ? (
                          <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                        ) : (
                          <XCircle className="w-4 h-4 text-red-600 dark:text-red-400" />
                        )}
                        <span>
                          {practiceCorrect
                            ? 'Correct!'
                            : `Correct answer: ${q.correctAnswer}${q.unit ? ` ${q.unit}` : ''}`}
                        </span>
                      </div>
                      <RichMathContent content={q.explanation} className="text-xs sm:text-sm" />
                      {q.wrongOptionNotes && (
                        <p className="text-xs text-ink-600 dark:text-paper-300 mt-2 pt-2 border-t border-ink-900/10 dark:border-paper-100/10">
                          <strong>Why other options miss:</strong> {q.wrongOptionNotes}
                        </p>
                      )}
                    </div>
                  )}
                </div>
              )}

              {/* Prev / Next Navigation */}
              <div className="flex items-center justify-between mt-7 pt-5 border-t border-ink-900/10 dark:border-paper-100/10">
                <button
                  type="button"
                  disabled={currentIdx === 0}
                  onClick={() => setCurrentIdx((i) => Math.max(0, i - 1))}
                  className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl border border-ink-900/15 dark:border-paper-100/15 text-xs font-semibold disabled:opacity-40"
                >
                  <ChevronLeft className="w-4 h-4" />
                  Previous
                </button>

                {currentIdx < total - 1 ? (
                  <button
                    type="button"
                    onClick={() => setCurrentIdx((i) => Math.min(total - 1, i + 1))}
                    className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-xl bg-ink-900 dark:bg-paper-100 text-paper-50 dark:text-ink-950 text-xs font-semibold hover:bg-signal-600 dark:hover:bg-signal-500 dark:hover:text-white transition-colors"
                  >
                    Next question
                    <ChevronRight className="w-4 h-4" />
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => setShowSubmitModal(true)}
                    className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-xl bg-signal-500 text-white text-xs font-semibold hover:bg-signal-600"
                  >
                    Finish & Submit
                  </button>
                )}
              </div>
            </div>

            {/* Question Palette */}
            <aside className="lg:col-span-4 rounded-2xl border border-ink-900/10 dark:border-paper-100/10 bg-white dark:bg-ink-900 p-5">
              <h2 className="text-xs font-mono uppercase tracking-wider text-ink-500 dark:text-paper-400 mb-3">
                Question Palette ({answeredCount}/{total} answered)
              </h2>

              <div className="grid grid-cols-5 gap-2">
                {activeSet.questions.map((item, idx) => {
                  const isCurrent = idx === currentIdx;
                  const isAnswered = Boolean(answers[item.id]?.trim());
                  const isFlagged = Boolean(flaggedIds[item.id]);

                  let style =
                    'bg-paper-100 dark:bg-ink-950 text-ink-700 dark:text-paper-300 border-ink-900/15 dark:border-paper-100/15';
                  if (isFlagged) {
                    style = 'bg-amber-500/20 text-amber-800 dark:text-amber-200 border-amber-500';
                  } else if (isAnswered) {
                    style = 'bg-emerald-500/20 text-emerald-800 dark:text-emerald-200 border-emerald-500';
                  }

                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => setCurrentIdx(idx)}
                      className={`h-10 rounded-lg border text-xs font-mono font-bold transition-all ${style} ${
                        isCurrent ? 'ring-2 ring-signal-500 ring-offset-1 dark:ring-offset-ink-900' : ''
                      }`}
                    >
                      {idx + 1}
                    </button>
                  );
                })}
              </div>

              <div className="mt-4 pt-4 border-t border-ink-900/10 dark:border-paper-100/10 space-y-1.5 text-xs text-ink-600 dark:text-paper-300">
                <div className="flex items-center gap-2">
                  <span className="w-3 h-3 rounded bg-emerald-500/30 border border-emerald-500" />
                  <span>Answered ({answeredCount})</span>
                </div>
                <div className="flex items-center gap-2">
                  <span className="w-3 h-3 rounded bg-amber-500/30 border border-amber-500" />
                  <span>Flagged for review ({flaggedCount})</span>
                </div>
                <div className="flex items-center gap-2">
                  <span className="w-3 h-3 rounded bg-paper-100 dark:bg-ink-950 border border-ink-900/20 dark:border-paper-100/20" />
                  <span>Unanswered ({total - answeredCount})</span>
                </div>
              </div>
            </aside>
          </div>
        </div>

        {/* Submit Confirmation Modal */}
        {showSubmitModal && (
          <div className="fixed inset-0 z-50 bg-ink-950/70 backdrop-blur-sm flex items-center justify-center p-4">
            <div className="w-full max-w-md rounded-2xl bg-white dark:bg-ink-900 border border-ink-900/15 dark:border-paper-100/15 p-6 shadow-2xl">
              <h3 className="text-lg font-display font-bold text-ink-900 dark:text-paper-50">
                Ready to submit your CBT?
              </h3>
              <p className="text-sm text-ink-600 dark:text-paper-300 mt-2">
                You answered <strong>{answeredCount} of {total}</strong> questions
                {flaggedCount > 0 ? ` (${flaggedCount} flagged for review)` : ''}.
              </p>
              {total - answeredCount > 0 && (
                <div className="mt-3 p-3 rounded-xl bg-amber-500/10 border border-amber-500/30 text-xs text-amber-800 dark:text-amber-200 flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>{total - answeredCount} unanswered question(s) will be scored as zero.</span>
                </div>
              )}
              <div className="flex justify-end gap-2 mt-5">
                <button
                  type="button"
                  onClick={() => setShowSubmitModal(false)}
                  className="px-4 py-2 rounded-lg border border-ink-900/15 dark:border-paper-100/15 text-xs font-semibold"
                >
                  Keep reviewing
                </button>
                <button
                  type="button"
                  onClick={() => finalizeExam(false)}
                  className="px-5 py-2 rounded-lg bg-signal-500 text-white text-xs font-semibold hover:bg-signal-600"
                >
                  Submit & grade now
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    );
  }

  // ==================== RENDER: RESULTS ====================
  if (stage === 'results' && activeSet && lastAttempt) {
    const avgSecPerQ = Math.round(lastAttempt.durationSeconds / Math.max(1, lastAttempt.totalQuestions));

    return (
      <div className="min-h-screen pt-20 pb-24 lg:pb-12 bg-paper-50 dark:bg-ink-950">
        <div className="max-w-5xl mx-auto px-4 sm:px-6">
          {/* Score Hero Card */}
          <div className="rounded-2xl border border-ink-900/10 dark:border-paper-100/10 bg-white dark:bg-ink-900 p-6 sm:p-8">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-6">
              <div>
                <div className="text-xs font-mono uppercase tracking-wider text-signal-600 dark:text-signal-400">
                  CBT Results · {lastAttempt.courseCode}
                </div>
                <h1 className="text-2xl sm:text-3xl font-display font-bold text-ink-900 dark:text-paper-50 mt-1">
                  {lastAttempt.setTitle}
                </h1>
                <p className="text-sm text-ink-600 dark:text-paper-300 mt-1">
                  Completed in {formatClock(lastAttempt.durationSeconds)} · Average {avgSecPerQ}s per question · Current Streak:{' '}
                  <strong className="text-signal-600 dark:text-signal-400">{displayStreak} day{displayStreak === 1 ? '' : 's'}</strong>
                </p>
              </div>

              <div className="flex items-center gap-4">
                <div className="text-right">
                  <div className="text-4xl font-display font-bold text-ink-900 dark:text-paper-50">
                    {lastAttempt.scorePercent}%
                  </div>
                  <div className="text-xs font-mono text-ink-500 dark:text-paper-400">
                    {lastAttempt.correctCount} / {lastAttempt.totalQuestions} correct
                  </div>
                </div>
              </div>
            </div>

            {/* Topic Breakdown */}
            <div className="mt-6 pt-5 border-t border-ink-900/10 dark:border-paper-100/10">
              <h2 className="text-xs font-mono uppercase tracking-wider text-ink-500 dark:text-paper-400 mb-3">
                Topic-by-Topic Breakdown
              </h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {Object.entries(lastAttempt.topicBreakdown).map(([topic, stats]) => {
                  const pct = Math.round((stats.correct / Math.max(1, stats.total)) * 100);
                  return (
                    <div
                      key={topic}
                      className="p-3 rounded-xl border border-ink-900/10 dark:border-paper-100/10 bg-paper-50 dark:bg-ink-950"
                    >
                      <div className="flex items-center justify-between text-xs font-semibold mb-1.5">
                        <span className="truncate pr-2">{topic}</span>
                        <span className={pct >= 70 ? 'text-emerald-600 dark:text-emerald-400' : 'text-amber-600 dark:text-amber-400'}>
                          {pct}% ({stats.correct}/{stats.total})
                        </span>
                      </div>
                      <div className="h-1.5 rounded-full bg-ink-900/10 dark:bg-paper-100/10 overflow-hidden">
                        <div
                          className={`h-full ${pct >= 70 ? 'bg-emerald-500' : 'bg-amber-500'}`}
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Post-Exam Action Buttons */}
            <div className="mt-6 flex flex-wrap gap-2.5">
              {lastAttempt.weakTopics.length > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    setStage('lobby');
                    setGenTopic(lastAttempt.weakTopics.join(', '));
                    handleGenerateAiCbt(lastAttempt.weakTopics.join(', '));
                  }}
                  className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-signal-500 text-white text-xs font-semibold hover:bg-signal-600"
                >
                  <Target className="w-3.5 h-3.5" />
                  Practise my weak topics
                </button>
              )}
              <button
                type="button"
                onClick={handleShareScoreToCommunity}
                className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-ink-900 dark:bg-paper-100 text-paper-50 dark:text-ink-950 text-xs font-semibold"
              >
                <Share2 className="w-3.5 h-3.5" />
                Share score to Community
              </button>
              <button
                type="button"
                onClick={() => startExamSet(activeSet, activeMode)}
                className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl border border-ink-900/15 dark:border-paper-100/15 text-xs font-semibold"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                Retake set
              </button>
              <button
                type="button"
                onClick={() => setStage('lobby')}
                className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl border border-ink-900/15 dark:border-paper-100/15 text-xs font-semibold"
              >
                Back to CBT Hub
              </button>
            </div>
          </div>

          {/* Detailed Question-by-Question Review */}
          <div className="mt-6 space-y-4">
            <h2 className="text-sm font-mono uppercase tracking-wider text-ink-500 dark:text-paper-400">
              Full Solution Review ({activeSet.questions.length} Questions)
            </h2>
            {activeSet.questions.map((q, idx) => {
              const userAns = answers[q.id] || '';
              const ok = isAnswerCorrect(q, userAns);
              return (
                <article
                  key={q.id}
                  className={`rounded-2xl border p-5 bg-white dark:bg-ink-900 ${
                    ok
                      ? 'border-emerald-500/30'
                      : 'border-red-500/30'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 mb-2">
                    <span className="text-xs font-mono text-ink-500">
                      Q{idx + 1} · {q.topic}
                    </span>
                    <span
                      className={`inline-flex items-center gap-1 text-xs font-bold ${
                        ok ? 'text-emerald-600 dark:text-emerald-400' : 'text-red-600 dark:text-red-400'
                      }`}
                    >
                      {ok ? <CheckCircle2 className="w-4 h-4" /> : <XCircle className="w-4 h-4" />}
                      {ok ? 'Correct' : 'Incorrect'}
                    </span>
                  </div>

                  <RichMathContent content={q.question} className="text-sm sm:text-base" />

                  <div className="mt-3 grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                    <div className="p-2.5 rounded-lg bg-paper-50 dark:bg-ink-950 border border-ink-900/10 dark:border-paper-100/10">
                      <span className="text-ink-500 block">Your answer:</span>
                      <strong className={ok ? 'text-emerald-600 dark:text-emerald-400' : 'text-red-600 dark:text-red-400'}>
                        {userAns || '(Unanswered)'} {userAns && q.unit ? q.unit : ''}
                      </strong>
                    </div>
                    <div className="p-2.5 rounded-lg bg-emerald-500/5 border border-emerald-500/20">
                      <span className="text-ink-500 block">Correct answer:</span>
                      <strong className="text-emerald-700 dark:text-emerald-300">
                        {q.correctAnswer} {q.unit || ''}
                      </strong>
                    </div>
                  </div>

                  <div className="mt-3 pt-3 border-t border-ink-900/10 dark:border-paper-100/10">
                    <div className="text-[11px] font-mono uppercase tracking-wider text-signal-600 dark:text-signal-400 mb-1">
                      Step-by-step Explanation
                    </div>
                    <RichMathContent content={q.explanation} className="text-xs sm:text-sm" />
                    {q.wrongOptionNotes && (
                      <p className="text-xs text-ink-600 dark:text-paper-300 mt-2">
                        <strong>Why wrong options fail:</strong> {q.wrongOptionNotes}
                      </p>
                    )}
                  </div>
                </article>
              );
            })}
          </div>
        </div>
      </div>
    );
  }

  // ==================== RENDER: LOBBY & PROGRESS DASHBOARD ====================
  return (
    <div className="min-h-screen pt-20 pb-24 lg:pb-12 bg-paper-50 dark:bg-ink-950">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        {/* Header */}
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 pb-6 border-b border-ink-900/10 dark:border-paper-100/10">
          <div>
            <div className="flex items-center gap-2 text-xs font-mono uppercase tracking-wider text-signal-600 dark:text-signal-400">
              <Zap className="w-4 h-4" />
              <span>Exam-Grade CBT Practice & Progress Analytics</span>
            </div>
            <h1 className="text-2xl sm:text-3xl font-display font-bold text-ink-900 dark:text-paper-50 mt-1">
              Practise like it’s the exam hall
            </h1>
          </div>

          <div className="flex flex-wrap gap-2">
            <Link
              to="/courses"
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-ink-900/15 dark:border-paper-100/15 bg-white dark:bg-ink-900 text-xs font-semibold"
            >
              <BookOpen className="w-3.5 h-3.5 text-signal-500" />
              Browse Courses
            </Link>
            <button
              type="button"
              onClick={() => setShowBuilder(true)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-ink-900 dark:bg-paper-100 text-paper-50 dark:text-ink-950 text-xs font-semibold hover:bg-signal-600 dark:hover:bg-signal-500 dark:hover:text-white transition-colors"
            >
              <Plus className="w-3.5 h-3.5" />
              Create CBT Set
            </button>
          </div>
        </div>

        {/* Study Streak & Progress Metrics Strip */}
        <div className="mt-6 grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
          <div className="rounded-2xl border border-ink-900/10 dark:border-paper-100/10 bg-white dark:bg-ink-900 p-4">
            <div className="flex items-center justify-between text-xs text-ink-500 dark:text-paper-400">
              <span>Daily Study Streak</span>
              <Flame className={`w-4 h-4 ${displayStreak > 0 ? 'text-signal-500' : 'text-ink-400'}`} />
            </div>
            <div className="text-2xl sm:text-3xl font-display font-bold text-ink-900 dark:text-paper-50 mt-1">
              {displayStreak} <span className="text-sm font-normal text-ink-500">day{displayStreak === 1 ? '' : 's'}</span>
            </div>
            <p className="text-[11px] text-ink-500 mt-1">Tracked in WAT (Lagos time)</p>
          </div>

          <div className="rounded-2xl border border-ink-900/10 dark:border-paper-100/10 bg-white dark:bg-ink-900 p-4">
            <div className="flex items-center justify-between text-xs text-ink-500 dark:text-paper-400">
              <span>Average Accuracy</span>
              <BarChart3 className="w-4 h-4 text-emerald-500" />
            </div>
            <div className="text-2xl sm:text-3xl font-display font-bold text-ink-900 dark:text-paper-50 mt-1">
              {analytics.avgScore}%
            </div>
            <p className="text-[11px] text-ink-500 mt-1">{analytics.totalTests} test{analytics.totalTests === 1 ? '' : 's'} completed</p>
          </div>

          <div className="rounded-2xl border border-ink-900/10 dark:border-paper-100/10 bg-white dark:bg-ink-900 p-4">
            <div className="flex items-center justify-between text-xs text-ink-500 dark:text-paper-400">
              <span>Mastered Topics</span>
              <Award className="w-4 h-4 text-amber-500" />
            </div>
            <div className="text-2xl sm:text-3xl font-display font-bold text-ink-900 dark:text-paper-50 mt-1">
              {analytics.masteredTopics.length}
            </div>
            <p className="text-[11px] text-ink-500 mt-1 truncate">
              {analytics.masteredTopics[0] || 'Score 75%+ on any topic'}
            </p>
          </div>

          <div className="rounded-2xl border border-ink-900/10 dark:border-paper-100/10 bg-white dark:bg-ink-900 p-4">
            <div className="flex items-center justify-between text-xs text-ink-500 dark:text-paper-400">
              <span>Exam Countdown</span>
              <Calendar className="w-4 h-4 text-signal-500" />
            </div>
            <div className="text-2xl sm:text-3xl font-display font-bold text-ink-900 dark:text-paper-50 mt-1">
              {daysUntilExam !== null && daysUntilExam >= 0 ? `${daysUntilExam}d` : 'Set date'}
            </div>
            <p className="text-[11px] text-ink-500 mt-1 truncate">
              {examTitle || 'Add your exam below'}
            </p>
          </div>
        </div>

        <div className="mt-6 grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* AI CBT Generator Panel */}
          <section className="lg:col-span-5 rounded-2xl border border-signal-500/30 bg-white dark:bg-ink-900 p-5 sm:p-6">
            <div className="flex items-center gap-2 text-xs font-mono uppercase tracking-wider text-signal-600 dark:text-signal-400">
              <Sparkles className="w-4 h-4" />
              <span>Generate Custom AI CBT</span>
            </div>
            <h2 className="text-lg font-display font-bold text-ink-900 dark:text-paper-50 mt-1">
              Build a timed test on any topic or note
            </h2>

            {noteSourceTitle && (
              <div className="mt-3 p-3 rounded-xl bg-signal-500/10 border border-signal-500/30 flex items-center justify-between gap-2 text-xs">
                <span>
                  Generating directly from your uploaded note: <strong>{noteSourceTitle}</strong>
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setNoteSourceText('');
                    setNoteSourceTitle('');
                  }}
                  className="text-signal-600 font-semibold hover:underline shrink-0"
                >
                  Clear
                </button>
              </div>
            )}

            <div className="mt-4 space-y-3.5">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-mono uppercase text-ink-500 mb-1">
                    Course Code
                  </label>
                  <input
                    type="text"
                    value={genCourse}
                    onChange={(e) => setGenCourse(e.target.value.toUpperCase())}
                    placeholder="e.g. MEE 203"
                    className="w-full px-3 py-2 text-sm rounded-lg border border-ink-900/15 dark:border-paper-100/15 bg-paper-50 dark:bg-ink-950 font-mono"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-mono uppercase text-ink-500 mb-1">
                    Mode
                  </label>
                  <select
                    value={genMode}
                    onChange={(e) => setGenMode(e.target.value as 'practice' | 'exam')}
                    className="w-full px-3 py-2 text-sm rounded-lg border border-ink-900/15 dark:border-paper-100/15 bg-paper-50 dark:bg-ink-950"
                  >
                    <option value="exam">Exam Mode (Results at end)</option>
                    <option value="practice">Practice (Instant feedback)</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-mono uppercase text-ink-500 mb-1">
                  Topic or Syllabus Area
                </label>
                <input
                  type="text"
                  value={genTopic}
                  onChange={(e) => setGenTopic(e.target.value)}
                  placeholder="e.g. Shear force & bending moment diagrams, Rankine cycle"
                  className="w-full px-3 py-2 text-sm rounded-lg border border-ink-900/15 dark:border-paper-100/15 bg-paper-50 dark:bg-ink-950"
                />
              </div>

              <div className="grid grid-cols-3 gap-2.5">
                <div>
                  <label className="block text-[11px] font-mono uppercase text-ink-500 mb-1">
                    Questions
                  </label>
                  <select
                    value={genCount}
                    onChange={(e) => setGenCount(Number(e.target.value))}
                    className="w-full px-2.5 py-2 text-sm rounded-lg border border-ink-900/15 dark:border-paper-100/15 bg-paper-50 dark:bg-ink-950"
                  >
                    {[5, 10, 15, 20, 30, 50].map((n) => (
                      <option key={n} value={n}>
                        {n} Qs
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-mono uppercase text-ink-500 mb-1">
                    Difficulty
                  </label>
                  <select
                    value={genDifficulty}
                    onChange={(e) => setGenDifficulty(e.target.value as 'easy' | 'exam' | 'hard')}
                    className="w-full px-2.5 py-2 text-sm rounded-lg border border-ink-900/15 dark:border-paper-100/15 bg-paper-50 dark:bg-ink-950"
                  >
                    <option value="easy">Easy</option>
                    <option value="exam">Exam Standard</option>
                    <option value="hard">Hard / Finals</option>
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-mono uppercase text-ink-500 mb-1">
                    Time Limit
                  </label>
                  <select
                    value={genTimeMinutes}
                    onChange={(e) => setGenTimeMinutes(Number(e.target.value))}
                    className="w-full px-2.5 py-2 text-sm rounded-lg border border-ink-900/15 dark:border-paper-100/15 bg-paper-50 dark:bg-ink-950"
                  >
                    {[5, 10, 15, 20, 30, 45, 60].map((m) => (
                      <option key={m} value={m}>
                        {m} min
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-mono uppercase text-ink-500 mb-1.5">
                  Question Formats
                </label>
                <div className="flex flex-wrap gap-1.5">
                  {[
                    { id: 'mcq', label: 'MCQ' },
                    { id: 'tf', label: 'True / False' },
                    { id: 'numerical', label: 'Numerical (Units)' },
                    { id: 'short', label: 'Short Fill-in' },
                  ].map((fmt) => {
                    const active = genTypes.includes(fmt.id);
                    return (
                      <button
                        key={fmt.id}
                        type="button"
                        onClick={() => toggleType(fmt.id)}
                        className={`px-2.5 py-1.5 rounded-lg text-xs font-medium border transition-colors ${
                          active
                            ? 'border-signal-500 bg-signal-500/15 text-signal-700 dark:text-signal-300'
                            : 'border-ink-900/15 dark:border-paper-100/15 text-ink-600 dark:text-paper-400'
                        }`}
                      >
                        {fmt.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              <button
                type="button"
                disabled={generating}
                onClick={() => handleGenerateAiCbt()}
                className="w-full py-3 rounded-xl bg-signal-500 text-white text-sm font-semibold hover:bg-signal-600 disabled:opacity-50 inline-flex items-center justify-center gap-2 transition-colors"
              >
                {generating ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    {genProgressText || 'Validating questions & starting CBT...'}
                  </>
                ) : (
                  <>
                    <Play className="w-4 h-4 fill-current" />
                    Generate & Start CBT
                  </>
                )}
              </button>
            </div>

            {/* Exam Date Study Planner */}
            <form
              onSubmit={handleSaveExamPlan}
              className="mt-6 pt-5 border-t border-ink-900/10 dark:border-paper-100/10"
            >
              <div className="text-xs font-mono uppercase tracking-wider text-ink-500 mb-2">
                Exam Date Study Planner
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <input
                  type="text"
                  value={examTitle}
                  onChange={(e) => setExamTitle(e.target.value)}
                  placeholder="e.g. First Semester Finals"
                  className="px-3 py-2 text-xs rounded-lg border border-ink-900/15 dark:border-paper-100/15 bg-paper-50 dark:bg-ink-950"
                />
                <input
                  type="date"
                  value={examDate}
                  onChange={(e) => setExamDate(e.target.value)}
                  className="px-3 py-2 text-xs rounded-lg border border-ink-900/15 dark:border-paper-100/15 bg-paper-50 dark:bg-ink-950"
                />
              </div>
              <div className="flex items-center justify-between mt-2.5">
                <span className="text-[11px] text-ink-500">
                  {daysUntilExam !== null && daysUntilExam > 0
                    ? `Target: ${Math.max(5, Math.ceil(150 / daysUntilExam))} CBT questions/day`
                    : 'Set an exam date to pace your revision.'}
                </span>
                <button
                  type="submit"
                  disabled={savingPlan}
                  className="px-3 py-1.5 rounded-lg bg-ink-900 dark:bg-paper-100 text-paper-50 dark:text-ink-950 text-xs font-semibold"
                >
                  Save target
                </button>
              </div>
            </form>
          </section>

          {/* Curated & Student CBT Question Bank */}
          <section className="lg:col-span-7 space-y-5">
            {analytics.weakTopics.length > 0 && (
              <div className="rounded-2xl border border-amber-500/30 bg-amber-500/5 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <div className="text-xs font-mono uppercase tracking-wider text-amber-700 dark:text-amber-300">
                    Focus Areas Detected
                  </div>
                  <p className="text-xs text-ink-700 dark:text-paper-200 mt-0.5">
                    Your recent CBT scores suggest revising:{' '}
                    <strong>{analytics.weakTopics.slice(0, 3).join(', ')}</strong>
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => handleGenerateAiCbt(analytics.weakTopics.slice(0, 2).join(', '))}
                  className="shrink-0 px-3.5 py-2 rounded-lg bg-amber-500 text-ink-950 text-xs font-bold hover:bg-amber-400"
                >
                  Drill weak topics
                </button>
              </div>
            )}

            <div>
              <h2 className="text-sm font-mono uppercase tracking-wider text-ink-500 dark:text-paper-400 mb-3">
                Past-Question-Style & Community CBT Bank ({allSets.length})
              </h2>
              <div className="space-y-3">
                {allSets.map((set) => (
                  <article
                    key={set.id}
                    className="rounded-2xl border border-ink-900/10 dark:border-paper-100/10 bg-white dark:bg-ink-900 p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 hover:border-signal-500/40 transition-colors"
                  >
                    <div>
                      <div className="flex items-center gap-2 text-[11px] font-mono text-signal-600 dark:text-signal-400">
                        <span className="font-bold">{set.courseCode}</span>
                        <span className="text-ink-400">· {set.level}</span>
                        <span className="text-ink-400">
                          · {set.questions.length} Qs · {set.timeLimitMinutes} min
                        </span>
                      </div>
                      <h3 className="text-base font-display font-bold text-ink-900 dark:text-paper-50 mt-0.5">
                        {set.title}
                      </h3>
                      <p className="text-xs text-ink-500 dark:text-paper-400 mt-0.5">
                        {set.discipline} · By {set.creatorName || (set.source === 'admin' ? 'NIGINE Team' : 'Student')}
                      </p>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => startExamSet(set, 'practice')}
                        className="px-3.5 py-2 rounded-lg border border-ink-900/15 dark:border-paper-100/15 text-xs font-semibold hover:border-signal-500 transition-colors"
                      >
                        Practice
                      </button>
                      <button
                        type="button"
                        onClick={() => startExamSet(set, 'exam')}
                        className="px-4 py-2 rounded-lg bg-ink-900 dark:bg-paper-100 text-paper-50 dark:text-ink-950 text-xs font-semibold hover:bg-signal-600 dark:hover:bg-signal-500 dark:hover:text-white transition-colors"
                      >
                        Exam Mode
                      </button>
                    </div>
                  </article>
                ))}
              </div>
            </div>

            {/* Recent Attempts */}
            {attempts.length > 0 && (
              <div>
                <h2 className="text-sm font-mono uppercase tracking-wider text-ink-500 dark:text-paper-400 mb-3">
                  Recent CBT History
                </h2>
                <div className="rounded-2xl border border-ink-900/10 dark:border-paper-100/10 bg-white dark:bg-ink-900 divide-y divide-ink-900/10 dark:divide-paper-100/10">
                  {attempts.slice(0, 6).map((att) => (
                    <div
                      key={att.id}
                      className="px-4 py-3 flex items-center justify-between gap-3 text-xs"
                    >
                      <div className="min-w-0">
                        <div className="font-semibold text-ink-900 dark:text-paper-100 truncate">
                          {att.setTitle}
                        </div>
                        <div className="text-ink-500 font-mono">
                          {att.courseCode} · {att.mode} · {new Date(att.createdAt).toLocaleDateString()}
                        </div>
                      </div>
                      <div
                        className={`font-mono font-bold text-sm shrink-0 ${
                          att.scorePercent >= 70
                            ? 'text-emerald-600 dark:text-emerald-400'
                            : 'text-amber-600 dark:text-amber-400'
                        }`}
                      >
                        {att.scorePercent}%
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </section>
        </div>
      </div>

      {/* Create Custom Student CBT Set Modal */}
      {showBuilder && (
        <div className="fixed inset-0 z-50 bg-ink-950/75 backdrop-blur-sm overflow-y-auto p-4 flex items-start justify-center">
          <form
            onSubmit={handleSaveCustomSet}
            className="w-full max-w-2xl my-8 rounded-2xl bg-white dark:bg-ink-900 border border-ink-900/15 dark:border-paper-100/15 p-5 sm:p-6 shadow-2xl"
          >
            <h3 className="text-lg font-display font-bold text-ink-900 dark:text-paper-50">
              Create a Student CBT Set
            </h3>
            <p className="text-xs text-ink-500 mt-1">
              Build a practice pack for your class or study group and publish it to the bank.
            </p>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mt-4">
              <div className="sm:col-span-2">
                <label className="block text-[11px] font-mono uppercase text-ink-500 mb-1">
                  Set Title
                </label>
                <input
                  required
                  type="text"
                  value={builderTitle}
                  onChange={(e) => setBuilderTitle(e.target.value)}
                  placeholder="e.g. FUTA MEE 301 Fluid Mechanics Past Questions"
                  className="w-full px-3 py-2 text-sm rounded-lg border border-ink-900/15 dark:border-paper-100/15 bg-paper-50 dark:bg-ink-950"
                />
              </div>
              <div>
                <label className="block text-[11px] font-mono uppercase text-ink-500 mb-1">
                  Course Code
                </label>
                <input
                  required
                  type="text"
                  value={builderCourse}
                  onChange={(e) => setBuilderCourse(e.target.value.toUpperCase())}
                  className="w-full px-3 py-2 text-sm rounded-lg border border-ink-900/15 dark:border-paper-100/15 bg-paper-50 dark:bg-ink-950 font-mono"
                />
              </div>
              <div>
                <label className="block text-[11px] font-mono uppercase text-ink-500 mb-1">
                  Time Limit (minutes)
                </label>
                <input
                  type="number"
                  min={3}
                  max={90}
                  value={builderTime}
                  onChange={(e) => setBuilderTime(Number(e.target.value))}
                  className="w-full px-3 py-2 text-sm rounded-lg border border-ink-900/15 dark:border-paper-100/15 bg-paper-50 dark:bg-ink-950"
                />
              </div>
              <div>
                <label className="block text-[11px] font-mono uppercase text-ink-500 mb-1">
                  Department
                </label>
                <select
                  value={builderDiscipline}
                  onChange={(e) => setBuilderDiscipline(e.target.value)}
                  className="w-full px-3 py-2 text-sm rounded-lg border border-ink-900/15 dark:border-paper-100/15 bg-paper-50 dark:bg-ink-950"
                >
                  {ENGINEERING_DISCIPLINES.map((d) => (
                    <option key={d} value={d}>
                      {d}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-mono uppercase text-ink-500 mb-1">
                  Level
                </label>
                <select
                  value={builderLevel}
                  onChange={(e) => setBuilderLevel(e.target.value as typeof builderLevel)}
                  className="w-full px-3 py-2 text-sm rounded-lg border border-ink-900/15 dark:border-paper-100/15 bg-paper-50 dark:bg-ink-950"
                >
                  {ENGINEERING_LEVELS.map((l) => (
                    <option key={l} value={l}>
                      {l}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="mt-5 space-y-4">
              {builderQuestions.map((bq, idx) => (
                <div
                  key={bq.id}
                  className="p-4 rounded-xl border border-ink-900/15 dark:border-paper-100/15 bg-paper-50 dark:bg-ink-950 space-y-2.5"
                >
                  <div className="flex items-center justify-between text-xs font-mono">
                    <span className="font-bold">Question {idx + 1}</span>
                    <select
                      value={bq.type}
                      onChange={(e) => {
                        const t = e.target.value as CbtQuestionType;
                        setBuilderQuestions((prev) =>
                          prev.map((item, i) =>
                            i === idx
                              ? {
                                  ...item,
                                  type: t,
                                  options: t === 'true_false' ? ['True', 'False'] : ['', '', '', ''],
                                }
                              : item
                          )
                        );
                      }}
                      className="px-2 py-1 rounded border border-ink-900/15 dark:border-paper-100/15 bg-white dark:bg-ink-900"
                    >
                      <option value="mcq">MCQ (4 options)</option>
                      <option value="true_false">True / False</option>
                      <option value="numerical">Numerical</option>
                      <option value="short">Short Answer</option>
                    </select>
                  </div>
                  <textarea
                    rows={2}
                    placeholder="Question text (supports KaTeX like $F = ma$)"
                    value={bq.question}
                    onChange={(e) =>
                      setBuilderQuestions((prev) =>
                        prev.map((item, i) => (i === idx ? { ...item, question: e.target.value } : item))
                      )
                    }
                    className="w-full px-3 py-2 text-xs rounded-lg border border-ink-900/15 dark:border-paper-100/15 bg-white dark:bg-ink-900"
                  />
                  {bq.type === 'mcq' && (
                    <div className="grid grid-cols-2 gap-2">
                      {[0, 1, 2, 3].map((optIdx) => (
                        <input
                          key={optIdx}
                          type="text"
                          placeholder={`Option ${String.fromCharCode(65 + optIdx)}`}
                          value={bq.options[optIdx] || ''}
                          onChange={(e) =>
                            setBuilderQuestions((prev) =>
                              prev.map((item, i) => {
                                if (i !== idx) return item;
                                const opts = [...item.options];
                                opts[optIdx] = e.target.value;
                                return { ...item, options: opts };
                              })
                            )
                          }
                          className="px-2.5 py-1.5 text-xs rounded-lg border border-ink-900/15 dark:border-paper-100/15 bg-white dark:bg-ink-900"
                        />
                      ))}
                    </div>
                  )}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <input
                      type="text"
                      placeholder={
                        bq.type === 'mcq'
                          ? 'Exact correct option text'
                          : bq.type === 'true_false'
                          ? 'True or False'
                          : 'Correct answer'
                      }
                      value={bq.correctAnswer}
                      onChange={(e) =>
                        setBuilderQuestions((prev) =>
                          prev.map((item, i) =>
                            i === idx ? { ...item, correctAnswer: e.target.value } : item
                          )
                        )
                      }
                      className="px-2.5 py-1.5 text-xs rounded-lg border border-ink-900/15 dark:border-paper-100/15 bg-white dark:bg-ink-900"
                    />
                    <input
                      type="text"
                      placeholder="Short explanation"
                      value={bq.explanation}
                      onChange={(e) =>
                        setBuilderQuestions((prev) =>
                          prev.map((item, i) =>
                            i === idx ? { ...item, explanation: e.target.value } : item
                          )
                        )
                      }
                      className="px-2.5 py-1.5 text-xs rounded-lg border border-ink-900/15 dark:border-paper-100/15 bg-white dark:bg-ink-900"
                    />
                  </div>
                </div>
              ))}

              <button
                type="button"
                onClick={() =>
                  setBuilderQuestions((prev) => [
                    ...prev,
                    {
                      id: `bq_${Date.now()}`,
                      type: 'mcq',
                      topic: 'General',
                      difficulty: 'medium',
                      question: '',
                      options: ['', '', '', ''],
                      correctAnswer: '',
                      explanation: '',
                    },
                  ])
                }
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-signal-600 dark:text-signal-400 hover:underline"
              >
                <Plus className="w-3.5 h-3.5" />
                Add another question
              </button>
            </div>

            <div className="flex justify-end gap-2 mt-6">
              <button
                type="button"
                onClick={() => setShowBuilder(false)}
                className="px-4 py-2 text-xs font-medium rounded-lg border border-ink-900/15 dark:border-paper-100/15"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={savingCustomSet}
                className="px-5 py-2 text-xs font-semibold rounded-lg bg-signal-500 text-white hover:bg-signal-600 disabled:opacity-50"
              >
                {savingCustomSet ? 'Publishing...' : 'Publish CBT Set'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}

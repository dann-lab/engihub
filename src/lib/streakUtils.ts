import { doc, updateDoc } from 'firebase/firestore';
import { db } from './firebase';

const LOCAL_STREAK_KEY = 'nigine_study_streak_v2';

export interface LocalStreakState {
  streakCount: number;
  lastStudyDate: string;
  totalQuestionsAnswered: number;
  totalCorrectAnswers: number;
}

/**
 * Returns YYYY-MM-DD in Africa/Lagos timezone (WAT, UTC+1) so Nigerian students'
 * streaks roll over accurately at midnight Nigerian time, regardless of browser UTC offset.
 */
export function getNigeriaDateKey(date: Date = new Date()): string {
  try {
    const parts = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Africa/Lagos',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).formatToParts(date);
    const y = parts.find((p) => p.type === 'year')?.value || String(date.getFullYear());
    const m = parts.find((p) => p.type === 'month')?.value || String(date.getMonth() + 1).padStart(2, '0');
    const d = parts.find((p) => p.type === 'day')?.value || String(date.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  } catch {
    return date.toISOString().slice(0, 10);
  }
}

export function getYesterdayDateKey(now: Date = new Date()): string {
  const yesterday = new Date(now.getTime() - 24 * 60 * 60 * 1000);
  return getNigeriaDateKey(yesterday);
}

export function computeNextStreak(
  currentStreak: number = 0,
  lastStudyDate: string = '',
  now: Date = new Date()
): { streakCount: number; lastStudyDate: string; incremented: boolean } {
  const today = getNigeriaDateKey(now);
  const yesterday = getYesterdayDateKey(now);

  if (lastStudyDate === today) {
    // Already studied today — keep current streak (at least 1)
    return {
      streakCount: Math.max(1, currentStreak),
      lastStudyDate: today,
      incremented: false,
    };
  }

  if (lastStudyDate === yesterday) {
    // Consecutive day! Increment streak!
    return {
      streakCount: Math.max(1, currentStreak) + 1,
      lastStudyDate: today,
      incremented: true,
    };
  }

  // First day or missed a day — start fresh at 1
  return {
    streakCount: 1,
    lastStudyDate: today,
    incremented: true,
  };
}

export function getEffectiveDisplayStreak(
  storedStreak: number = 0,
  lastStudyDate: string = ''
): number {
  if (!lastStudyDate || storedStreak <= 0) return 0;
  const today = getNigeriaDateKey();
  const yesterday = getYesterdayDateKey();
  if (lastStudyDate === today || lastStudyDate === yesterday) {
    return storedStreak;
  }
  return 0;
}

export function readLocalStreak(): LocalStreakState {
  try {
    const raw = localStorage.getItem(LOCAL_STREAK_KEY);
    if (!raw) {
      return { streakCount: 0, lastStudyDate: '', totalQuestionsAnswered: 0, totalCorrectAnswers: 0 };
    }
    return JSON.parse(raw) as LocalStreakState;
  } catch {
    return { streakCount: 0, lastStudyDate: '', totalQuestionsAnswered: 0, totalCorrectAnswers: 0 };
  }
}

export function saveLocalStreak(state: LocalStreakState): void {
  try {
    localStorage.setItem(LOCAL_STREAK_KEY, JSON.stringify(state));
  } catch {
    // ignore quota errors
  }
}

/**
 * Records a study activity (Tutor session, Note study, or CBT completion).
 * Properly increments the daily streak across consecutive calendar days in Africa/Lagos time,
 * persists locally immediately, and syncs to Firestore /users/{uid} when signed in.
 */
export async function recordStudyActivity(options: {
  uid?: string;
  currentStreak?: number;
  lastStudyDate?: string;
  currentQuestions?: number;
  currentCorrect?: number;
  addedQuestions?: number;
  addedCorrect?: number;
}): Promise<LocalStreakState> {
  const local = readLocalStreak();
  const baseStreak = Math.max(options.currentStreak ?? 0, local.streakCount);
  const baseDate = options.lastStudyDate || local.lastStudyDate;

  const next = computeNextStreak(baseStreak, baseDate);
  const totalQuestionsAnswered =
    Math.max(options.currentQuestions ?? 0, local.totalQuestionsAnswered) +
    (options.addedQuestions ?? 0);
  const totalCorrectAnswers =
    Math.max(options.currentCorrect ?? 0, local.totalCorrectAnswers) +
    (options.addedCorrect ?? 0);

  const updatedState: LocalStreakState = {
    streakCount: next.streakCount,
    lastStudyDate: next.lastStudyDate,
    totalQuestionsAnswered,
    totalCorrectAnswers,
  };

  saveLocalStreak(updatedState);

  if (options.uid) {
    try {
      await updateDoc(doc(db, 'users', options.uid), {
        streakCount: updatedState.streakCount,
        lastStudyDate: updatedState.lastStudyDate,
        totalQuestionsAnswered: updatedState.totalQuestionsAnswered,
        totalCorrectAnswers: updatedState.totalCorrectAnswers,
        updatedAt: new Date().toISOString(),
      });
    } catch {
      // Local state still saved cleanly; Firestore will sync on next online write
    }
  }

  return updatedState;
}

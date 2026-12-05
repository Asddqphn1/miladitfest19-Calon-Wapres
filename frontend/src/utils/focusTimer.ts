import hipFlexorStretchSvg from '@/assets/hip-flexor-stretch.svg';
import seatedSpinalTwistSvg from '@/assets/seated-spinal-twist.svg';
import standingCatCowSvg from '@/assets/standing-cat-cow.svg';

export const FOCUS_DURATION_MS = 1 * 60 * 1000;
export const DEMO_FOCUS_DURATION_MS = 15 * 1000;

export const SNOOZE_DURATION_MS = 5 * 60 * 1000;
export const DEMO_SNOOZE_DURATION_MS = 10 * 1000;

export const BREAK_STEP_DURATION_MS = 45 * 1000;
export const DEMO_BREAK_STEP_DURATION_MS = 5 * 1000;

export const MAX_SNOOZE_PER_SESSION = 1;
export const DEFAULT_BREAK_STRETCH_MINUTES = 3;

export const DAILY_SITTING_WARN_MIN = 240; // 4 jam
export const DAILY_SITTING_SAFE_LIMIT_MIN = 360; // 6 jam

export interface ActiveBreakMovement {
  id: 'seated-spinal-twist' | 'standing-cat-cow' | 'hip-flexor-stretch';
  title: string;
  subtitle: string;
  instruction: string;
  svgSrc: string;
}

export const ACTIVE_BREAK_MOVEMENTS: readonly ActiveBreakMovement[] = [
  {
    id: 'seated-spinal-twist',
    title: 'Seated Spinal Twist',
    subtitle: 'Mobilitas Tulang Belakang',
    instruction:
      'Duduk tegak di tepi kursi, lalu putar bahu perlahan ke kanan sambil menopang sandaran kursi. Tahan napas tenang sebelum berganti sisi kiri.',
    svgSrc: seatedSpinalTwistSvg,
  },
  {
    id: 'standing-cat-cow',
    title: 'Standing Cat-Cow',
    subtitle: 'Dekompresi Punggung Bawah',
    instruction:
      'Berdiri dengan tangan bertumpu di tepi meja, lengkungkan punggung ke atas saat mengembuskan napas. Turunkan perut perlahan dan buka dada saat menarik napas.',
    svgSrc: standingCatCowSvg,
  },
  {
    id: 'hip-flexor-stretch',
    title: 'Hip Flexor Stretch',
    subtitle: 'Peregangan Pinggul & Paha Depan',
    instruction:
      'Langkahkan satu kaki ke depan dalam posisi lunge berdiri dan jaga torso tetap tegak. Dorong pinggul perlahan ke depan hingga paha depan belakang terasa meregang.',
    svgSrc: hipFlexorStretchSvg,
  },
] as const;

export function getFocusDurationMs(demoMode: boolean): number {
  return demoMode ? DEMO_FOCUS_DURATION_MS : FOCUS_DURATION_MS;
}

export function getSnoozeDurationMs(demoMode: boolean): number {
  return demoMode ? DEMO_SNOOZE_DURATION_MS : SNOOZE_DURATION_MS;
}

export function getBreakStepDurationMs(demoMode: boolean): number {
  return demoMode ? DEMO_BREAK_STEP_DURATION_MS : BREAK_STEP_DURATION_MS;
}

export function formatCountdown(remainingMs: number): string {
  const totalSeconds = Math.max(0, Math.ceil(remainingMs / 1000));
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
}

export function formatHoursMinutes(totalMinutes: number): string {
  const safeMin = Math.max(0, Math.round(totalMinutes));
  const hours = Math.floor(safeMin / 60);
  const minutes = safeMin % 60;
  return `${hours}j ${String(minutes).padStart(2, '0')}m`;
}

const DAILY_SITTING_STORAGE_KEY = 'ergopulse_daily_sitting_v1';
const STREAK_STORAGE_KEY = 'ergopulse_streak_v1';

interface StoredDailySitting {
  userId: string;
  date: string;
  minutes: number;
}

interface StoredStreak {
  userId: string;
  daily_streak: number;
  last_active_date: string | null;
}

function getLocalDateKey(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function loadDailySittingMinutes(userId: string): number {
  if (typeof window === 'undefined' || !userId) return 0;
  try {
    const raw = window.localStorage.getItem(DAILY_SITTING_STORAGE_KEY);
    if (!raw) return 0;
    const parsed = JSON.parse(raw) as StoredDailySitting;
    if (parsed.userId === userId && parsed.date === getLocalDateKey() && Number.isFinite(parsed.minutes)) {
      return Math.max(0, parsed.minutes);
    }
    return 0;
  } catch {
    return 0;
  }
}

export function saveDailySittingMinutes(userId: string, minutes: number): void {
  if (typeof window === 'undefined' || !userId) return;
  try {
    const payload: StoredDailySitting = {
      userId,
      date: getLocalDateKey(),
      minutes: Math.max(0, Math.round(minutes)),
    };
    window.localStorage.setItem(DAILY_SITTING_STORAGE_KEY, JSON.stringify(payload));
  } catch {
    // Abaikan jika storage diblokir
  }
}

export function loadCachedStreak(userId: string): { daily_streak: number; last_active_date: string | null } {
  if (typeof window === 'undefined' || !userId) {
    return { daily_streak: 0, last_active_date: null };
  }
  try {
    const raw = window.localStorage.getItem(STREAK_STORAGE_KEY);
    if (!raw) return { daily_streak: 0, last_active_date: null };
    const parsed = JSON.parse(raw) as StoredStreak;
    if (parsed.userId === userId && Number.isFinite(parsed.daily_streak)) {
      return {
        daily_streak: Math.max(0, parsed.daily_streak),
        last_active_date: parsed.last_active_date ?? null,
      };
    }
    return { daily_streak: 0, last_active_date: null };
  } catch {
    return { daily_streak: 0, last_active_date: null };
  }
}

export function saveCachedStreak(
  userId: string,
  daily_streak: number,
  last_active_date: string | null,
): void {
  if (typeof window === 'undefined' || !userId) return;
  try {
    const payload: StoredStreak = {
      userId,
      daily_streak: Math.max(0, daily_streak),
      last_active_date,
    };
    window.localStorage.setItem(STREAK_STORAGE_KEY, JSON.stringify(payload));
  } catch {
    // Abaikan jika storage diblokir
  }
}

/**
 * Logika murni Fitur 6 — Katalog Micro-Exercise & GPAQ/IPAQ MET Tracker.
 * Nilai katalog wajib identik dengan backend app/schemas/exercise.py (EXERCISE_CATALOG)
 * dan docs/schema.md (tabel exercise_logs).
 */
import { z } from 'zod';
import type { ExerciseId, ExerciseLogResponse, StreakInfo, WeeklyProgress } from '@/types';
// Path relatif + ekstensi .ts agar selfcheck-micro-exercise.mjs (node --experimental-strip-types) bisa resolve.
import { EXERCISE_CATALOG, WHO_WEEKLY_MET_TARGET } from './lbpValidation.ts';

export const EXERCISE_IDS = [
  'desk-mobility',
  'lower-back-relief',
  'energizer-cardio',
  'core-spine-stability',
] as const;

/** Mirror ExerciseId backend: slug latihan yang diterima POST /api/exercise-logs. */
export const exerciseIdSchema = z.enum(EXERCISE_IDS);

/** Mirror ExerciseLogRequest backend (duration_min 1-60; katalog standar 5-15). */
export const exerciseLogSchema = z.object({
  exercise_id: exerciseIdSchema,
  duration_min: z
    .number({
      required_error: 'Durasi latihan wajib diisi.',
      invalid_type_error: 'Durasi latihan wajib diisi.',
    })
    .int('Durasi latihan harus bilangan bulat menit.')
    .min(1, 'Durasi latihan minimal 1 menit.')
    .max(60, 'Durasi latihan maksimal 60 menit.'),
});

export interface MicroExercise {
  id: ExerciseId;
  name: string;
  durationMin: number;
  met: number;
  description: string;
  steps: string[];
}

const EXERCISE_DETAILS: Record<ExerciseId, { description: string; steps: string[] }> = {
  'desk-mobility': {
    description:
      'Rangkaian gerakan ringan di meja kerja untuk melancarkan sirkulasi dan mengurangi kekakuan leher serta bahu.',
    steps: [
      'Putar bahu dan leher perlahan 8-10 kali.',
      'Regangkan lengan dan jari di depan dada.',
      'Berdiri dan duduk perlahan 8-10 kali.',
    ],
  },
  'lower-back-relief': {
    description:
      'Peregangan punggung bawah yang lembut untuk meredakan ketegangan otot penopang tulang belakang.',
    steps: [
      'Cat-cow berdiri dengan tangan bertumpu di meja.',
      'Peluk lutut ke dada sambil berdiri atau duduk.',
      'Lunge lembut untuk meregangkan pinggul.',
    ],
  },
  'energizer-cardio': {
    description:
      'Kardio ringan tanpa alat untuk mendongkrak energi dan menambah MET-menit harian lebih cepat.',
    steps: [
      'Jalan cepat atau jogging di tempat 2 menit.',
      'Lakukan jumping jack ringan 30-60 detik.',
      'Ulangi siklus dengan napas teratur.',
    ],
  },
  'core-spine-stability': {
    description:
      'Latihan stabilisasi otot inti agar postur duduk tegak dapat dipertahankan lebih lama.',
    steps: [
      'Plank adaptif (dinding atau meja) 20-30 detik.',
      'Bird-dog dari posisi berlutut, 8-10 kali per sisi.',
      'Jembatan pinggul perlahan 10 kali.',
    ],
  },
};

/** Katalog tampilan diturunkan dari EXERCISE_CATALOG (sumber angka id/nama/durasi/MET). */
export const MICRO_EXERCISES: MicroExercise[] = EXERCISE_CATALOG.map((item) => {
  const id = item.id as ExerciseId;
  return { ...item, id, ...EXERCISE_DETAILS[id] };
});

/** Demo Mode memadatkan seluruh program (5-15 menit) menjadi 15 detik, selaras timer fokus demo. */
export const DEMO_EXERCISE_DURATION_MS = 15_000;

export function getExerciseDurationMs(durationMin: number, demoMode: boolean): number {
  return demoMode ? DEMO_EXERCISE_DURATION_MS : Math.max(1, durationMin) * 60_000;
}

/** Rumus MET-menit = MET x durasi (sama dengan kolom GENERATED exercise_logs.met_minutes). */
export function estimateMetMinutes(durationMin: number, met: number): number {
  return Number((Math.max(0, durationMin) * Math.max(0, met)).toFixed(2));
}

export function formatMetValue(value: number): string {
  return value.toLocaleString('id-ID', { maximumFractionDigits: 2 });
}

/** Progres awal saat belum ada log & belum ada skrining (target default WHO 600). */
export function defaultWeeklyProgress(): WeeklyProgress {
  return {
    weekly_met: 0,
    weekly_met_target: WHO_WEEKLY_MET_TARGET,
    meets_target: false,
    progress_pct: 0,
  };
}

export interface LocalExerciseLogInput {
  exercise: MicroExercise;
  durationMin: number;
  userId: string;
  previousWeekly: WeeklyProgress | null;
  previousStreak: StreakInfo | null;
  /** Tanggal "hari ini"; default now (diterima eksplisit agar mudah diuji). */
  today?: Date;
}

/**
 * Fallback Mode Demo Lokal (tanpa backend): meniru perhitungan FastAPI, yaitu
 * met_minutes = MET x durasi, total MET 7 hari terakhir, dan aturan streak tanggal
 * UTC dari backend/app/services/streak_service.py (next_streak).
 */
export function buildLocalExerciseLog(input: LocalExerciseLogInput): ExerciseLogResponse {
  const { exercise, durationMin, userId, previousWeekly, previousStreak } = input;
  const today = input.today ?? new Date();
  const todayIso = today.toISOString().slice(0, 10);
  const yesterdayIso = new Date(today.getTime() - 86_400_000).toISOString().slice(0, 10);

  const metMinutes = estimateMetMinutes(durationMin, exercise.met);
  const target = previousWeekly?.weekly_met_target ?? WHO_WEEKLY_MET_TARGET;
  const total = Number(((previousWeekly?.weekly_met ?? 0) + metMinutes).toFixed(2));

  const lastActive = previousStreak?.last_active_date ?? null;
  let dailyStreak = previousStreak?.daily_streak ?? 0;
  let streakUpdated = false;
  let activeDate = lastActive;
  if (lastActive !== todayIso) {
    dailyStreak = lastActive === yesterdayIso ? dailyStreak + 1 : 1;
    streakUpdated = true;
    activeDate = todayIso;
  }

  return {
    id: `demo-exercise-${today.getTime()}`,
    user_id: userId,
    exercise_id: exercise.id,
    exercise_name: exercise.name,
    duration_min: durationMin,
    met_value: exercise.met,
    met_minutes: metMinutes,
    created_at: today.toISOString(),
    weekly: {
      weekly_met: total,
      weekly_met_target: target,
      meets_target: total >= target,
      progress_pct: target > 0 ? Math.min(100, Math.round((total / target) * 100)) : 100,
    },
    streak: {
      daily_streak: dailyStreak,
      last_active_date: activeDate,
      streak_updated: streakUpdated,
    },
  };
}

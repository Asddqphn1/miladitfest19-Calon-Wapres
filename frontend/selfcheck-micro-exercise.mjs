/**
 * Self-check logika murni Fitur 6 (katalog, estimasi MET-menit, durasi Demo Mode,
 * validasi payload, dan fallback streak Mode Demo Lokal).
 * Jalankan: node --experimental-strip-types selfcheck-micro-exercise.mjs
 */
import assert from 'node:assert/strict';
import {
  DEMO_EXERCISE_DURATION_MS,
  MICRO_EXERCISES,
  buildLocalExerciseLog,
  estimateMetMinutes,
  exerciseLogSchema,
  getExerciseDurationMs,
} from './src/utils/microExercise.ts';

// Katalog wajib identik dengan backend app/schemas/exercise.py & docs/schema.md
assert.equal(MICRO_EXERCISES.length, 4);
assert.deepEqual(
  MICRO_EXERCISES.map((exercise) => exercise.id),
  ['desk-mobility', 'lower-back-relief', 'energizer-cardio', 'core-spine-stability'],
);
assert.deepEqual(
  MICRO_EXERCISES.map((exercise) => [exercise.durationMin, exercise.met]),
  [
    [5, 3],
    [10, 3.5],
    [10, 5],
    [15, 4],
  ],
);

// MET-menit = MET x durasi (kolom GENERATED exercise_logs.met_minutes)
assert.equal(estimateMetMinutes(10, 3.5), 35);
assert.equal(estimateMetMinutes(15, 4), 60);
assert.equal(estimateMetMinutes(0, 5), 0);

// Timer: menit penuh di mode normal, 15 detik di Demo Mode
assert.equal(getExerciseDurationMs(10, false), 600_000);
assert.equal(getExerciseDurationMs(5, true), DEMO_EXERCISE_DURATION_MS);

// Payload POST /api/exercise-logs: tolak durasi 0/61 dan exercise_id di luar katalog
assert.throws(() => exerciseLogSchema.parse({ exercise_id: 'desk-mobility', duration_min: 0 }));
assert.throws(() => exerciseLogSchema.parse({ exercise_id: 'desk-mobility', duration_min: 61 }));
assert.throws(() => exerciseLogSchema.parse({ exercise_id: 'unknown', duration_min: 10 }));
assert.deepEqual(exerciseLogSchema.parse({ exercise_id: 'energizer-cardio', duration_min: 10 }), {
  exercise_id: 'energizer-cardio',
  duration_min: 10,
});

const lowerBack = MICRO_EXERCISES.find((exercise) => exercise.id === 'lower-back-relief');
const cardio = MICRO_EXERCISES.find((exercise) => exercise.id === 'energizer-cardio');
assert.ok(lowerBack && cardio);

// Fallback demo lokal: met_minutes, weekly, dan streak mengikuti aturan backend
const day1 = buildLocalExerciseLog({
  exercise: lowerBack,
  durationMin: 10,
  userId: 'user-1',
  previousWeekly: null,
  previousStreak: null,
  today: new Date('2026-12-05T10:00:00Z'),
});
assert.equal(day1.exercise_name, 'Lower Back Relief');
assert.equal(day1.met_minutes, 35);
assert.equal(day1.weekly.weekly_met, 35);
assert.equal(day1.weekly.progress_pct, 6);
assert.equal(day1.streak.daily_streak, 1);
assert.equal(day1.streak.last_active_date, '2026-12-05');

const day2 = buildLocalExerciseLog({
  exercise: cardio,
  durationMin: 10,
  userId: 'user-1',
  previousWeekly: day1.weekly,
  previousStreak: day1.streak,
  today: new Date('2026-12-06T10:00:00Z'),
});
assert.equal(day2.weekly.weekly_met, 85);
assert.equal(day2.streak.daily_streak, 2);
assert.equal(day2.streak.streak_updated, true);

// Hari yang sama: streak tidak berubah (aturan next_streak backend)
const sameDay = buildLocalExerciseLog({
  exercise: cardio,
  durationMin: 10,
  userId: 'user-1',
  previousWeekly: day2.weekly,
  previousStreak: day2.streak,
  today: new Date('2026-12-06T18:00:00Z'),
});
assert.equal(sameDay.streak.daily_streak, 2);
assert.equal(sameDay.streak.streak_updated, false);
assert.equal(sameDay.weekly.weekly_met, 135);

console.log('PASS selfcheck-micro-exercise');

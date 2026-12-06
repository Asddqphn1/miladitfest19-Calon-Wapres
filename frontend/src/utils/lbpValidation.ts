import { z } from 'zod';
import type { LbpAssessment, LbpAssessmentRequest, LbpRiskLevel } from '@/types';

/** Target aktivitas mingguan WHO (default profiles.weekly_met_target, docs/schema.md). */
export const WHO_WEEKLY_MET_TARGET = 600;

export type RebaQuestionId = 'neck_posture' | 'trunk_posture' | 'lower_back_support';

export interface RebaOption {
  value: 1 | 3 | 5;
  label: string;
}

export interface RebaQuestion {
  id: RebaQuestionId;
  title: string;
  hint: string;
  options: RebaOption[];
}

/** 3 pertanyaan postur REBA sederhana; tiap jawaban bernilai 1/3/5 sehingga skor REBA = 3-15.
 *  Label opsi disamakan dengan panduan visual /public/reba-guide.jpg. */
export const REBA_QUESTIONS: RebaQuestion[] = [
  {
    id: 'neck_posture',
    title: 'Posisi leher saat duduk',
    hint: 'Perhatikan posisi kepala relatif terhadap bahu.',
    options: [
      { value: 1, label: 'Tegak & sejajar (~0 derajat)' },
      { value: 3, label: 'Sedikit maju (0-15 derajat)' },
      { value: 5, label: 'Menunduk (>15 derajat)' },
    ],
  },
  {
    id: 'trunk_posture',
    title: 'Posisi punggung atas & bahu',
    hint: 'Perhatikan lengkung punggung dan posisi bahu.',
    options: [
      { value: 1, label: 'Bersandar tegak' },
      { value: 3, label: 'Agak membungkuk' },
      { value: 5, label: 'Melengkung / bungkuk (<70 derajat)' },
    ],
  },
  {
    id: 'lower_back_support',
    title: 'Dukungan punggung bawah & kaki',
    hint: 'Periksa sandaran pinggang dan pijakan kaki.',
    options: [
      { value: 1, label: 'Tersangga penuh & kaki menapak' },
      { value: 3, label: 'Sanggahan sebagian' },
      { value: 5, label: 'Tanpa sanggahan' },
    ],
  },
];

function rebaField(title: string) {
  return z
    .number({
      required_error: `Pilih opsi untuk ${title}.`,
      invalid_type_error: `Pilih opsi untuk ${title}.`,
    })
    .refine((value) => value === 1 || value === 3 || value === 5, {
      message: `Pilih opsi untuk ${title}.`,
    });
}

/**
 * Validasi form skrining baseline LBP.
 * Menolak field kosong (NaN dari input angka), angka negatif, dan durasi duduk > 24 jam.
 */
export const lbpScreeningSchema = z.object({
  sitting_hours: z
    .number({
      required_error: 'Durasi duduk harian wajib diisi.',
      invalid_type_error: 'Durasi duduk harian wajib diisi.',
    })
    .min(0, 'Durasi duduk tidak boleh negatif.')
    .max(24, 'Durasi duduk maksimal 24 jam per hari.'),
  neck_posture: rebaField('posisi leher'),
  trunk_posture: rebaField('punggung atas dan bahu'),
  lower_back_support: rebaField('dukungan punggung bawah'),
  ipaq_met: z
    .number({
      required_error: 'Aktivitas fisik mingguan wajib diisi.',
      invalid_type_error: 'Aktivitas fisik mingguan wajib diisi.',
    })
    .min(0, 'Aktivitas mingguan tidak boleh negatif.')
    .max(999999.99, 'Nilai aktivitas mingguan terlalu besar.'),
  pain_scale: z
    .number({
      required_error: 'Skala nyeri wajib diisi.',
      invalid_type_error: 'Skala nyeri wajib diisi.',
    })
    .int('Skala nyeri harus bilangan bulat.')
    .min(0, 'Skala nyeri minimal 0.')
    .max(10, 'Skala nyeri maksimal 10.'),
  hasRedFlagSymptoms: z.boolean(),
});

export type LbpScreeningFormValues = z.infer<typeof lbpScreeningSchema>;

/** Aturan Red-Flag Safety Gate: pain_scale >= 7 atau gejala saraf terdeteksi. */
export function isLbpRedFlag(input: {
  pain_scale: number;
  has_red_flag_symptoms?: boolean;
  is_red_flag?: boolean;
}): boolean {
  return Boolean(input.is_red_flag) || input.pain_scale >= 7 || Boolean(input.has_red_flag_symptoms);
}

/** Skor REBA sederhana = jumlah jawaban 3 pertanyaan (rentang 3-15, sesuai CHECK reba_score). */
export function toLbpAssessmentRequest(values: LbpScreeningFormValues): LbpAssessmentRequest {
  return {
    sitting_hours: Number(values.sitting_hours.toFixed(1)),
    reba_score: values.neck_posture + values.trunk_posture + values.lower_back_support,
    ipaq_met: Number(values.ipaq_met.toFixed(2)),
    pain_scale: values.pain_scale,
    has_red_flag_symptoms: Boolean(values.hasRedFlagSymptoms),
  };
}

export interface IpaqPreset {
  label: string;
  met: number;
}

export const IPAQ_PRESETS: IpaqPreset[] = [
  { label: 'Tidak aktif', met: 0 },
  { label: 'Aktif ringan', met: 300 },
  { label: 'Target WHO', met: WHO_WEEKLY_MET_TARGET },
  { label: 'Sangat aktif', met: 1500 },
];

/** Katalog 4 latihan tanpa alat (PRD Fitur 6) untuk tombol pintasan rekomendasi. */
export interface ExerciseShortcut {
  id: string;
  name: string;
  durationMin: number;
  met: number;
}

export const EXERCISE_CATALOG: ExerciseShortcut[] = [
  { id: 'desk-mobility', name: 'Desk Mobility Flow', durationMin: 5, met: 3 },
  { id: 'lower-back-relief', name: 'Lower Back Relief', durationMin: 10, met: 3.5 },
  { id: 'energizer-cardio', name: 'Energizer Cardio Break', durationMin: 10, met: 5 },
  { id: 'core-spine-stability', name: 'Core & Spine Stability', durationMin: 15, met: 4 },
];

const RECOMMENDATION_BY_RISK: Record<LbpRiskLevel, string[]> = {
  Rendah: ['desk-mobility', 'energizer-cardio'],
  Sedang: ['lower-back-relief', 'desk-mobility'],
  Tinggi: ['lower-back-relief', 'core-spine-stability'],
};

/** Pakai rekomendasi dari backend bila ada; jika Red-Flag aktif, selalu kosong ([]) demi keselamatan. */
export function resolveRecommendedExercises(
  risk: LbpRiskLevel,
  fromApi?: string[],
  redFlag = false,
): ExerciseShortcut[] {
  if (redFlag) return [];
  const ids = fromApi && fromApi.length > 0 ? fromApi : RECOMMENDATION_BY_RISK[risk];
  const matched = EXERCISE_CATALOG.filter((exercise) => ids.includes(exercise.id));
  const fallback = EXERCISE_CATALOG.filter((exercise) =>
    RECOMMENDATION_BY_RISK[risk].includes(exercise.id),
  );
  return (matched.length > 0 ? matched : fallback).slice(0, 2);
}

/** Cadangan kalkulasi lokal khusus Mode Demo Lokal bila server FastAPI tidak aktif. */
export function buildLocalLbpAssessmentFallback(
  input: LbpAssessmentRequest,
  userId: string,
): LbpAssessment {
  const sittingPts =
    input.sitting_hours >= 8 ? 30 : input.sitting_hours >= 6 ? 20 : input.sitting_hours >= 4 ? 10 : 0;
  const rebaPts =
    input.reba_score >= 11 ? 35 : input.reba_score >= 8 ? 25 : input.reba_score >= 4 ? 15 : 0;
  const painPts =
    input.pain_scale >= 7 ? 25 : input.pain_scale >= 4 ? 15 : input.pain_scale >= 1 ? 5 : 0;
  const activityPts =
    input.ipaq_met < 300 ? 10 : input.ipaq_met < WHO_WEEKLY_MET_TARGET ? 5 : 0;
  const total = sittingPts + rebaPts + painPts + activityPts;

  const isRedFlag = isLbpRedFlag(input);
  const risk_level: LbpRiskLevel = isRedFlag
    ? 'Tinggi'
    : total >= 60
      ? 'Tinggi'
      : total >= 30
        ? 'Sedang'
        : 'Rendah';

  return {
    id: `demo-lbp-${Date.now()}`,
    user_id: userId,
    sitting_hours: input.sitting_hours,
    reba_score: input.reba_score,
    ipaq_met: input.ipaq_met,
    pain_scale: input.pain_scale,
    has_red_flag_symptoms: Boolean(input.has_red_flag_symptoms),
    is_red_flag: isRedFlag,
    risk_level,
    recommended_exercises: isRedFlag ? [] : RECOMMENDATION_BY_RISK[risk_level],
    created_at: new Date().toISOString(),
  };
}

export const RISK_BADGE_VARIANT: Record<LbpRiskLevel, 'success' | 'warning' | 'danger'> = {
  Rendah: 'success',
  Sedang: 'warning',
  Tinggi: 'danger',
};

export const RISK_COPY: Record<LbpRiskLevel, { title: string; description: string }> = {
  Rendah: {
    title: 'Risiko LBP Rendah',
    description:
      'Pola duduk dan aktivitas Anda tergolong sehat. Pertahankan jeda gerak setiap 45 menit.',
  },
  Sedang: {
    title: 'Risiko LBP Sedang',
    description:
      'Ada kebiasaan yang perlu diperbaiki. Tambah aktivitas fisik dan rapikan postur duduk Anda.',
  },
  Tinggi: {
    title: 'Risiko LBP Tinggi',
    description:
      'Duduk lama, postur membungkuk, dan nyeri menandakan risiko tinggi. Mulai latihan ringan, dan periksa ke dokter bila nyeri menetap.',
  },
};

/** Hasil hanya ditampilkan untuk pemiliknya (mencegah cache akun lain tampil di perangkat bersama). */
export function resolveOwnAssessment(
  assessment: LbpAssessment | null,
  userId: string | null | undefined,
): LbpAssessment | null {
  if (!assessment) return null;
  if (!assessment.user_id) return assessment;
  return assessment.user_id === userId ? assessment : null;
}

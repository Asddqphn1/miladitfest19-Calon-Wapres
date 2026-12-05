import type { CoachRequest, CoachResponse } from '@/types';

function clamp(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return min;
  return Math.min(max, Math.max(min, value));
}

/**
 * Menjaga presisi angka sesuai Pydantic Decimal constraint di backend/app/schemas/coach.py:
 * - sitting_hours: 0-24 (maks 1 desimal)
 * - good_posture_pct: 0-100 (maks 2 desimal)
 * - slouch_count: integer >= 0
 * - pain_scale: integer 0-10
 * - weekly_met: >= 0 (maks 2 desimal)
 */
export function sanitizeCoachRequest(input: CoachRequest): Required<CoachRequest> {
  return {
    sitting_hours: Number(clamp(input.sitting_hours, 0, 24).toFixed(1)),
    good_posture_pct: Number(clamp(input.good_posture_pct ?? 100, 0, 100).toFixed(2)),
    slouch_count: Math.min(100_000, Math.max(0, Math.round(input.slouch_count ?? 0))),
    pain_scale: Math.round(clamp(input.pain_scale ?? 0, 0, 10)),
    weekly_met: Number(Math.max(0, Number.isFinite(input.weekly_met) ? (input.weekly_met ?? 0) : 0).toFixed(2)),
  };
}

/**
 * Cadangan deterministik sisi client apabila server FastAPI sedang offline /
 * tidak terjangkau atau saat menggunakan Mode Demo Lokal tanpa backend.
 */
export function buildLocalCoachFallback(input: CoachRequest): CoachResponse {
  const clean = sanitizeCoachRequest(input);
  const { sitting_hours: sitting, good_posture_pct: posture, slouch_count: slouch, pain_scale: pain, weekly_met: met } =
    clean;

  const issues: string[] = [];
  if (pain >= 4) {
    issues.push(`nyeri punggung bawah level ${pain}/10`);
  }
  if (posture < 70) {
    issues.push(`postur baik hanya ${posture.toFixed(0)}% dari sesi`);
  }
  if (slouch >= 5) {
    issues.push(`${slouch} kali peringatan membungkuk`);
  }
  if (sitting >= 6) {
    issues.push(`duduk ${sitting.toFixed(1)} jam per hari`);
  }
  if (met < 600) {
    issues.push(`aktivitas mingguan ${met.toFixed(0)} MET-menit (di bawah target WHO 600)`);
  }

  const evaluation =
    issues.length > 0
      ? `Perlu perhatian: ${issues.slice(0, 3).join(', ')}. Kombinasi ini meningkatkan risiko Low Back Pain bila dibiarkan tanpa perbaikan.`
      : `Kondisi Anda tergolong terjaga: duduk ${sitting.toFixed(1)} jam/hari, postur baik ${posture.toFixed(0)}%, dan aktivitas ${met.toFixed(0)} MET-menit/minggu. Pertahankan pola ini.`;

  let desk_fix: string;
  if (posture < 70 || slouch >= 5) {
    desk_fix =
      'Naikkan monitor sampai mata sejajar sepertiga atas layar, keyboard sejajar siku, dan sandarkan punggung bawah penuh ke sandaran kursi.';
  } else if (sitting >= 6) {
    desk_fix =
      'Pecah waktu duduk: berdiri atau jalan 2–3 menit setiap sesi fokus, dan pastikan kedua kaki menapak rata di lantai saat bekerja.';
  } else {
    desk_fix =
      'Jaga jarak layar sejauh satu lengan, hindari membungkuk ke arah laptop, dan atur pencahayaan agar tidak menunduk melihat layar.';
  }

  let recommended_exercise: string;
  if (pain >= 4) {
    recommended_exercise =
      'Lower Back Relief (10 menit, 3.5 MET) untuk meredakan ketegangan punggung bawah.';
  } else if (posture < 70 || slouch >= 5) {
    recommended_exercise =
      'Core & Spine Stability (15 menit, 4.0 MET) untuk memperkuat penopang postur.';
  } else if (met < 600) {
    recommended_exercise =
      'Energizer Cardio Break (10 menit, 5.0 MET) untuk mengejar target aktivitas mingguan.';
  } else {
    recommended_exercise = 'Desk Mobility Flow (5 menit, 3.0 MET) sebagai pemeliharaan harian.';
  }

  return {
    evaluation,
    desk_fix,
    recommended_exercise,
    source: 'fallback',
  };
}

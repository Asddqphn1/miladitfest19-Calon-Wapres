/**
 * Kontrak tipe data Frontend <-> Backend ErgoPulse.
 * Seluruh nama field mengacu pada docs/schema.md & docs/architecture.md.
 */

export type UserRole = 'mahasiswa' | 'pekerja';
export type UserGender = 'L' | 'P';

export interface Profile {
  id: string;
  full_name: string;
  role: UserRole;
  gender: UserGender | null;
  weekly_met_target: number;
  daily_streak: number;
  last_active_date: string | null;
  created_at: string;
  updated_at: string;
}

export interface AuthUser {
  id: string;
  email: string;
  full_name: string;
  role: UserRole;
  gender: UserGender | null;
}

export type AuthProviderMode = 'supabase' | 'demo-local';

export interface HealthCheckResponse {
  status: string;
  [key: string]: unknown;
}

export interface HealthCheckResult {
  ok: boolean;
  httpStatus: number | null;
  latencyMs: number | null;
  data: HealthCheckResponse | null;
  checkedAt: string;
  error: string | null;
  endpoint: string;
}

/** Fitur 2 — Skrining Baseline & Kalkulator Risiko LBP (POST /api/lbp-assessments). */
export type LbpRiskLevel = 'Rendah' | 'Sedang' | 'Tinggi';

export interface LbpAssessmentRequest {
  /** Durasi duduk harian (jam), 0-24 */
  sitting_hours: number;
  /** Skor postur REBA sederhana, 1-15 */
  reba_score: number;
  /** Aktivitas mingguan awal (MET-menit/minggu) */
  ipaq_met: number;
  /** Skala nyeri punggung bawah, 0-10 */
  pain_scale: number;
}

export interface LbpAssessment extends LbpAssessmentRequest {
  id: string;
  user_id: string;
  risk_level: LbpRiskLevel;
  created_at: string;
  /** Opsional: exercise_id rekomendasi dari backend; FE punya fallback berdasarkan risk_level. */
  recommended_exercises?: string[];
}

/** Fitur 3 — AI Webcam Posture Guard (100% Client-Side). */
export type PostureStatus =
  | 'IDLE'
  | 'CALIBRATING'
  | 'GOOD'
  | 'SLOUCHING'
  | 'LOW_LIGHT'
  | 'CAMERA_DENIED';

export interface PostureCalibration {
  thetaBase: number;
  /** Rasio leher tegak rata-rata saat kalibrasi: (midShoulder.y - midEar.y) / shoulderWidth. */
  baseNeckRatio: number;
  /** Lebar bahu tegak rata-rata saat kalibrasi (jarak Euclidean landmark 11-12, koordinat ternormalisasi). */
  baseShoulderWidth: number;
  calibratedAt: string;
}

export interface PostureMetricsSnapshot {
  /** Persentase postur tegak selama sesi (mengacu pada focus_sessions.good_posture_pct di schema.md) */
  good_posture_pct: number;
  /** Frekuensi peringatan membungkuk (mengacu pada focus_sessions.slouch_count di schema.md) */
  slouch_count: number;
}

/** Fitur 4 — Adaptive Ergonomic Timer & Layar Active Break (POST /api/focus-sessions). */
export type FocusTimerStatus = 'IDLE' | 'RUNNING' | 'PAUSED' | 'BREAK_ACTIVE';

export interface TimerState {
  status: FocusTimerStatus;
  targetDurationMs: number;
  accumulatedElapsedMs: number;
  startedAtMs: number | null;
  sessionFocusElapsedMs: number;
  snoozeCount: number;
}

export interface FocusSessionRequest {
  /** Durasi duduk fokus (menit), 0-1440 */
  duration_min: number;
  /** Persentase postur tegak selama sesi (0-100) */
  good_posture_pct: number;
  /** Frekuensi peringatan membungkuk selama sesi */
  slouch_count: number;
  /** True jika pengguna menuntaskan Active Break */
  break_completed: boolean;
  /** Menit peregangan (default 3 jika break selesai, 0 jika tidak) */
  stretch_minutes?: number;
}

export interface StreakInfo {
  daily_streak: number;
  last_active_date: string | null;
  streak_updated: boolean;
}

export interface FocusSessionResponse {
  id: string;
  user_id: string;
  duration_min: number;
  good_posture_pct: number;
  slouch_count: number;
  break_completed: boolean;
  stretch_minutes: number;
  created_at: string;
  streak: StreakInfo;
}

/** Fitur 5 — AI Ergonomic Coach (POST /api/ai-coach). */
export type CoachSource = 'ai' | 'fallback';

export interface CoachRequest {
  /** Durasi duduk harian (jam), 0-24, maks 1 desimal */
  sitting_hours: number;
  /** Persentase postur baik sesi terakhir (0-100), maks 2 desimal */
  good_posture_pct?: number;
  /** Jumlah peringatan membungkuk sesi terakhir */
  slouch_count?: number;
  /** Skala nyeri punggung bawah (0-10) */
  pain_scale?: number;
  /** Aktivitas fisik mingguan (MET-menit/minggu) */
  weekly_met?: number;
}

export interface CoachResponse {
  evaluation: string;
  desk_fix: string;
  recommended_exercise: string;
  source: CoachSource;
}

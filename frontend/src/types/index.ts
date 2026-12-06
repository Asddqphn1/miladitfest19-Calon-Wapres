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
  /** Opsional: tanda bahaya saraf (nyeri menjalar ke kaki, kesemutan, mati rasa) */
  has_red_flag_symptoms?: boolean;
}

export interface LbpAssessment extends LbpAssessmentRequest {
  id: string;
  user_id: string;
  risk_level: LbpRiskLevel;
  created_at: string;
  /** True jika pain_scale >= 7 atau has_red_flag_symptoms True (Red-Flag Safety Gate). */
  is_red_flag?: boolean;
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
export type CoachSource = 'ai' | 'fallback' | 'red_flag_gate';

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
  /** Tanda bahaya saraf: nyeri menjalar ke kaki, kesemutan, atau mati rasa */
  has_red_flag_symptoms?: boolean;
}

export interface CoachResponse {
  evaluation: string;
  desk_fix: string;
  recommended_exercise: string;
  source: CoachSource;
}

/** Fitur 6 — Katalog Micro-Exercise & GPAQ/IPAQ MET Tracker (POST /api/exercise-logs). */
export type ExerciseId =
  | 'desk-mobility'
  | 'lower-back-relief'
  | 'energizer-cardio'
  | 'core-spine-stability';

export interface ExerciseLogRequest {
  /** Slug latihan dari katalog 4 micro-exercise (kunci EXERCISE_CATALOG di backend). */
  exercise_id: ExerciseId;
  /** Durasi latihan dalam menit, 1-60 (katalog standar 5-15). */
  duration_min: number;
}

/** Progres target aktivitas mingguan untuk progress bar dashboard (backend WeeklyProgress). */
export interface WeeklyProgress {
  /** Total MET-menit 7 hari terakhir (termasuk log ini). */
  weekly_met: number;
  /** Target mingguan dari profiles.weekly_met_target (default WHO 600). */
  weekly_met_target: number;
  meets_target: boolean;
  /** Progres 0-100 (dibatasi 100) untuk progress bar. */
  progress_pct: number;
}

/** Baris exercise_logs + progres mingguan + status streak (backend ExerciseLogResponse). */
export interface ExerciseLogResponse {
  id: string;
  user_id: string;
  exercise_id: string;
  exercise_name: string;
  duration_min: number;
  met_value: number;
  /** MET x durasi; dihitung otomatis PostgreSQL (kolom GENERATED). */
  met_minutes: number;
  created_at: string;
  weekly: WeeklyProgress;
  streak: StreakInfo;
}

/** Fitur 7 — Peer-Support & Streak Leaderboard (tabel groups & group_members, docs/schema.md). */
export interface GroupCreateRequest {
  /** Nama grup, 2-80 karakter (CHECK char_length(name) >= 2). */
  name: string;
}

export interface GroupSummary {
  id: string;
  name: string;
  /** Kode undangan unik 6 karakter A-Z0-9 (mis. ERG94X). */
  invite_code: string;
  created_at: string;
}

/** Respons 201 POST /api/groups — pembuat otomatis menjadi anggota pertama. */
export interface GroupCreatedResponse extends GroupSummary {
  member_count: number;
}

export interface JoinGroupRequest {
  /** Kode undangan 6 karakter; dinormalisasi ke huruf kapital sebelum dikirim. */
  invite_code: string;
}

/** Respons 200 POST /api/groups/join. */
export interface JoinGroupResponse {
  group_id: string;
  group_name: string;
  invite_code: string;
  member_count: number;
  /** True jika keanggotaan lama dipindah (aturan 1 user = 1 grup aktif). */
  switched: boolean;
}

/** Satu baris papan peringkat (view weekly_leaderboard_view + peringkat). */
export interface LeaderboardEntry {
  rank: number;
  user_id: string;
  full_name: string;
  daily_streak: number;
  /** Total MET-menit 7 hari terakhir (exercise_logs). */
  weekly_met: number;
  /** Total menit peregangan 7 hari terakhir (focus_sessions). */
  weekly_stretch_min: number;
}

/** Respons 200 GET /api/groups/{code}/leaderboard. */
export interface LeaderboardResponse {
  group: GroupSummary;
  total_members: number;
  generated_at: string;
  /** Urut weekly_met DESC, lalu weekly_stretch_min DESC, lalu daily_streak DESC. */
  entries: LeaderboardEntry[];
}

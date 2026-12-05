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

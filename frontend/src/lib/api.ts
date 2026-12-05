import { getSavedAccessToken, supabase } from '@/lib/supabase';
import type {
  CoachRequest,
  CoachResponse,
  FocusSessionRequest,
  FocusSessionResponse,
  HealthCheckResponse,
  HealthCheckResult,
  LbpAssessment,
  LbpAssessmentRequest,
} from '@/types';
import { sanitizeCoachRequest } from '@/utils/coachFallback';

export const API_BASE_URL = (import.meta.env.VITE_API_URL || 'http://localhost:8000').replace(
  /\/+$/,
  '',
);

export class ApiClientError extends Error {
  readonly status: number | null;
  readonly payload: unknown;

  constructor(message: string, status: number | null = null, payload: unknown = null) {
    super(message);
    this.name = 'ApiClientError';
    this.status = status;
    this.payload = payload;
  }
}

export async function resolveAccessToken(): Promise<string | null> {
  if (supabase) {
    try {
      const { data } = await supabase.auth.getSession();
      if (data.session?.access_token) {
        return data.session.access_token;
      }
    } catch {
      // Lanjutkan ke fallback token tersimpan
    }
  }
  return getSavedAccessToken();
}

export interface ApiClientOptions extends RequestInit {
  timeoutMs?: number;
  skipAuth?: boolean;
}

export async function apiClient<T>(path: string, options: ApiClientOptions = {}): Promise<T> {
  const { timeoutMs = 8000, skipAuth = false, headers: customHeaders, body, ...rest } = options;
  const headers = new Headers(customHeaders);

  if (body !== undefined && body !== null && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  if (!skipAuth && !headers.has('Authorization')) {
    const token = await resolveAccessToken();
    if (token) {
      headers.set('Authorization', `Bearer ${token}`);
    }
  }

  const controller = new AbortController();
  const timeoutId = window.setTimeout(() => controller.abort(), timeoutMs);

  try {
    const targetUrl = path.startsWith('http') ? path : `${API_BASE_URL}${path}`;
    const response = await fetch(targetUrl, {
      ...rest,
      body,
      headers,
      signal: controller.signal,
    });

    const contentType = response.headers.get('content-type') ?? '';
    const isJson = contentType.includes('application/json');
    const payload = isJson ? await response.json().catch(() => null) : await response.text();

    if (!response.ok) {
      const message =
        typeof payload === 'object' && payload !== null && 'detail' in payload
          ? String((payload as { detail: unknown }).detail)
          : `Request gagal dengan status HTTP ${response.status}`;
      throw new ApiClientError(message, response.status, payload);
    }

    return payload as T;
  } catch (error) {
    if (error instanceof ApiClientError) {
      throw error;
    }
    if (error instanceof DOMException && error.name === 'AbortError') {
      throw new ApiClientError('Koneksi ke server FastAPI timeout.', null);
    }
    throw new ApiClientError(
      error instanceof Error ? error.message : 'Gagal terhubung ke server FastAPI.',
      null,
    );
  } finally {
    window.clearTimeout(timeoutId);
  }
}

export async function checkBackendHealth(): Promise<HealthCheckResult> {
  const endpoint = `${API_BASE_URL}/health`;
  const startedAt = performance.now();
  const controller = new AbortController();
  const timeoutId = window.setTimeout(() => controller.abort(), 6000);

  try {
    const token = await resolveAccessToken();
    const headers = new Headers();
    if (token) {
      headers.set('Authorization', `Bearer ${token}`);
    }

    const response = await fetch(endpoint, {
      method: 'GET',
      headers,
      signal: controller.signal,
    });

    const latencyMs = Math.round(performance.now() - startedAt);
    const contentType = response.headers.get('content-type') ?? '';
    let parsedData: HealthCheckResponse | null = null;

    if (contentType.includes('application/json')) {
      const json = await response.json().catch(() => null);
      if (json && typeof json === 'object') {
        parsedData = json as HealthCheckResponse;
      }
    } else {
      const text = await response.text().catch(() => '');
      if (text) {
        parsedData = { status: text };
      }
    }

    return {
      ok: response.ok,
      httpStatus: response.status,
      latencyMs,
      data: parsedData,
      checkedAt: new Date().toISOString(),
      error: response.ok ? null : `Server mengembalikan HTTP ${response.status}`,
      endpoint,
    };
  } catch (error) {
    const latencyMs = Math.round(performance.now() - startedAt);
    const message =
      error instanceof DOMException && error.name === 'AbortError'
        ? 'Timeout saat menghubungi FastAPI (pastikan uvicorn berjalan di port 8000).'
        : 'Tidak dapat terhubung ke FastAPI. Pastikan server berjalan di http://localhost:8000 dan CORS mengizinkan origin frontend.';

    return {
      ok: false,
      httpStatus: null,
      latencyMs,
      data: null,
      checkedAt: new Date().toISOString(),
      error: message,
      endpoint,
    };
  } finally {
    window.clearTimeout(timeoutId);
  }
}

/**
 * Fitur 2 — POST /api/lbp-assessments.
 * Backend menghitung risk_level (Rendah/Sedang/Tinggi) dan menyimpan baris lbp_assessments
 * ke Supabase. Respons dinormalisasi dari bentuk flat maupun terbungkus ({ data } / { assessment }).
 */
function pickAssessmentRow(payload: unknown): Record<string, unknown> | null {
  if (!payload || typeof payload !== 'object') return null;
  const record = payload as Record<string, unknown>;
  const nested = record.assessment ?? record.data;
  return nested && typeof nested === 'object' ? (nested as Record<string, unknown>) : record;
}

function toFiniteNumber(value: unknown, fallback: number): number {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
}

export async function createLbpAssessment(input: LbpAssessmentRequest): Promise<LbpAssessment> {
  const payload = await apiClient<unknown>('/api/lbp-assessments', {
    method: 'POST',
    body: JSON.stringify(input),
    timeoutMs: 15000,
  });

  const row = pickAssessmentRow(payload);
  const riskLevel = row?.risk_level;
  if (!row || (riskLevel !== 'Rendah' && riskLevel !== 'Sedang' && riskLevel !== 'Tinggi')) {
    throw new ApiClientError('Respons server tidak memuat risk_level yang valid.', null, payload);
  }

  const recommended = Array.isArray(row.recommended_exercises)
    ? row.recommended_exercises.filter((item): item is string => typeof item === 'string')
    : [];

  return {
    id: typeof row.id === 'string' ? row.id : '',
    user_id: typeof row.user_id === 'string' ? row.user_id : '',
    sitting_hours: toFiniteNumber(row.sitting_hours, input.sitting_hours),
    reba_score: toFiniteNumber(row.reba_score, input.reba_score),
    ipaq_met: toFiniteNumber(row.ipaq_met, input.ipaq_met),
    pain_scale: toFiniteNumber(row.pain_scale, input.pain_scale),
    risk_level: riskLevel,
    created_at: typeof row.created_at === 'string' ? row.created_at : new Date().toISOString(),
    recommended_exercises: recommended.length > 0 ? recommended : undefined,
  };
}

/**
 * Fitur 4 — POST /api/focus-sessions.
 * Mengirim log sesi fokus (duration_min, good_posture_pct, slouch_count,
 * break_completed, stretch_minutes) dan mengembalikan FocusSessionResponse beserta streak.
 */
export async function createFocusSession(
  input: FocusSessionRequest,
): Promise<FocusSessionResponse> {
  const sanitizedPayload: FocusSessionRequest = {
    duration_min: Math.min(1440, Math.max(0, Math.round(input.duration_min))),
    good_posture_pct: Number(Math.min(100, Math.max(0, input.good_posture_pct)).toFixed(2)),
    slouch_count: Math.max(0, Math.round(input.slouch_count)),
    break_completed: Boolean(input.break_completed),
    stretch_minutes:
      input.stretch_minutes !== undefined
        ? Math.min(1440, Math.max(0, Math.round(input.stretch_minutes)))
        : undefined,
  };

  return apiClient<FocusSessionResponse>('/api/focus-sessions', {
    method: 'POST',
    body: JSON.stringify(sanitizedPayload),
    timeoutMs: 15000,
  });
}

/**
 * Fitur 5 — POST /api/ai-coach.
 * Mengirim ringkasan angka sesi/skrining ke FastAPI (Gemini 2.5 Flash + rule-based fallback).
 */
export async function fetchAiCoachAdvice(input: CoachRequest): Promise<CoachResponse> {
  const sanitizedPayload = sanitizeCoachRequest(input);

  const response = await apiClient<CoachResponse>('/api/ai-coach', {
    method: 'POST',
    body: JSON.stringify(sanitizedPayload),
    timeoutMs: 10000,
  });

  if (
    !response ||
    typeof response.evaluation !== 'string' ||
    typeof response.desk_fix !== 'string' ||
    typeof response.recommended_exercise !== 'string'
  ) {
    throw new ApiClientError('Respons AI Coach tidak lengkap.', null, response);
  }

  return {
    evaluation: response.evaluation,
    desk_fix: response.desk_fix,
    recommended_exercise: response.recommended_exercise,
    source: response.source === 'ai' ? 'ai' : 'fallback',
  };
}

import { getSavedAccessToken, supabase } from '@/lib/supabase';
import type { HealthCheckResponse, HealthCheckResult } from '@/types';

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

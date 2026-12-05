import { createClient, type SupabaseClient, type User } from '@supabase/supabase-js';
import type { AuthUser, UserGender, UserRole } from '@/types';

const supabaseUrl = (import.meta.env.VITE_SUPABASE_URL ?? '').trim();
const supabaseAnonKey = (import.meta.env.VITE_SUPABASE_ANON_KEY ?? '').trim();

function isValidSupabaseConfig(url: string, anonKey: string): boolean {
  if (!url || !anonKey) return false;
  if (url.includes('your-project-id') || anonKey.includes('your-supabase-anon-key')) {
    return false;
  }
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

export const isSupabaseConfigured = isValidSupabaseConfig(supabaseUrl, supabaseAnonKey);

export const supabase: SupabaseClient | null = isSupabaseConfigured
  ? createClient(supabaseUrl, supabaseAnonKey, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true,
        storageKey: 'ergopulse-supabase-auth',
      },
    })
  : null;

export const ACCESS_TOKEN_STORAGE_KEY = 'ergopulse_access_token';
export const DEMO_SESSION_STORAGE_KEY = 'ergopulse_demo_session';

export interface StoredDemoSession {
  user: AuthUser;
  accessToken: string;
  createdAt: string;
}

export function saveAccessToken(token: string | null): void {
  if (typeof window === 'undefined') return;
  try {
    if (token) {
      window.localStorage.setItem(ACCESS_TOKEN_STORAGE_KEY, token);
    } else {
      window.localStorage.removeItem(ACCESS_TOKEN_STORAGE_KEY);
    }
  } catch {
    // Abaikan jika storage diblokir oleh mode privat browser
  }
}

export function getSavedAccessToken(): string | null {
  if (typeof window === 'undefined') return null;
  try {
    return window.localStorage.getItem(ACCESS_TOKEN_STORAGE_KEY);
  } catch {
    return null;
  }
}

export function clearSavedAccessToken(): void {
  saveAccessToken(null);
}

export function saveDemoSession(session: StoredDemoSession | null): void {
  if (typeof window === 'undefined') return;
  try {
    if (session) {
      window.localStorage.setItem(DEMO_SESSION_STORAGE_KEY, JSON.stringify(session));
    } else {
      window.localStorage.removeItem(DEMO_SESSION_STORAGE_KEY);
    }
  } catch {
    // Abaikan jika storage diblokir oleh mode privat browser
  }
}

export function getSavedDemoSession(): StoredDemoSession | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(DEMO_SESSION_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as StoredDemoSession;
    if (!parsed?.accessToken || !parsed?.user?.id) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function mapSupabaseUserToAuthUser(user: User): AuthUser {
  const meta = (user.user_metadata ?? {}) as Record<string, unknown>;
  const rawRole = meta.role;
  const role: UserRole = rawRole === 'pekerja' ? 'pekerja' : 'mahasiswa';

  const rawGender = meta.gender;
  const gender: UserGender | null = rawGender === 'L' || rawGender === 'P' ? rawGender : null;

  const fallbackName = user.email ? user.email.split('@')[0] : 'Pengguna ErgoPulse';
  const fullName =
    typeof meta.full_name === 'string' && meta.full_name.trim().length > 0
      ? meta.full_name.trim()
      : fallbackName;

  return {
    id: user.id,
    email: user.email ?? '',
    full_name: fullName,
    role,
    gender,
  };
}

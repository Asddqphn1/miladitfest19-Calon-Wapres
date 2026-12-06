import { create } from 'zustand';
import { toast } from 'sonner';
import { ApiClientError, checkBackendHealth, fetchAiCoachAdvice } from '@/lib/api';
import {
  clearSavedAccessToken,
  getSavedDemoSession,
  isSupabaseConfigured,
  mapSupabaseUserToAuthUser,
  saveAccessToken,
  saveDemoSession,
  supabase,
  type StoredDemoSession,
} from '@/lib/supabase';
import type {
  AuthProviderMode,
  AuthUser,
  CoachRequest,
  CoachResponse,
  FocusSessionResponse,
  HealthCheckResult,
  PostureCalibration,
  PostureStatus,
  TimerState,
} from '@/types';
import {
  mapSupabaseAuthError,
  type LoginFormValues,
  type RegisterFormValues,
} from '@/utils/authValidation';
import { buildLocalCoachFallback, isCoachRedFlag, sanitizeCoachRequest } from '@/utils/coachFallback';
import {
  FOCUS_DURATION_MS,
  getFocusDurationMs,
  getSnoozeDurationMs,
  loadCachedStreak,
  loadDailySittingMinutes,
  MAX_SNOOZE_PER_SESSION,
  saveCachedStreak,
  saveDailySittingMinutes,
} from '@/utils/focusTimer';

const DEMO_EMAIL = (import.meta.env.VITE_DEMO_EMAIL ?? 'demo@ergopulse.app').trim();
const DEMO_PASSWORD = (import.meta.env.VITE_DEMO_PASSWORD ?? 'ErgoPulseDemo2026!').trim();

export interface AuthActionResult {
  ok: boolean;
  message: string;
  needsEmailConfirmation?: boolean;
  provider?: AuthProviderMode;
}

interface AppState {
  user: AuthUser | null;
  accessToken: string | null;
  authProvider: AuthProviderMode | null;
  isAuthInitializing: boolean;
  isAuthSubmitting: boolean;
  isDemoSubmitting: boolean;
  backendHealth: HealthCheckResult | null;
  isCheckingHealth: boolean;

  postureStatus: PostureStatus;
  calibration: PostureCalibration | null;
  good_posture_pct: number;
  slouch_count: number;
  postureTotalSamples: number;
  postureGoodSamples: number;
  isAudioMuted: boolean;
  isSimulatedPostureMode: boolean;

  demoMode: boolean;
  timerState: TimerState;
  dailySittingMinutes: number;
  dailyStreak: number;
  lastActiveDate: string | null;
  lastFocusSession: FocusSessionResponse | null;

  coachAdvice: CoachResponse | null;
  lastCoachRequest: Required<CoachRequest> | null;
  isCoachLoading: boolean;
  coachOfflineFallbackUsed: boolean;
  coachError: string | null;

  initializeAuth: () => Promise<void>;
  loginWithEmail: (values: LoginFormValues) => Promise<AuthActionResult>;
  registerWithEmail: (values: RegisterFormValues) => Promise<AuthActionResult>;
  loginQuickDemo: () => Promise<AuthActionResult>;
  logout: () => Promise<void>;
  checkHealth: () => Promise<HealthCheckResult>;

  setPostureStatus: (status: PostureStatus) => void;
  setCalibration: (calibration: PostureCalibration | null) => void;
  recordPostureSample: (isGood: boolean) => void;
  incrementSlouchCount: () => void;
  resetPostureMetrics: () => void;
  resetSessionPostureCounters: () => void;
  toggleAudioMuted: () => void;
  setSimulatedPostureMode: (enabled: boolean) => void;

  toggleDemoMode: () => void;
  startTimer: () => void;
  pauseTimer: () => void;
  resetTimer: () => void;
  triggerActiveBreak: () => void;
  snoozeActiveBreak: () => boolean;
  completeFocusSession: (session: FocusSessionResponse, addedSittingMinutes: number) => void;

  requestCoachAdvice: (input: CoachRequest) => Promise<CoachResponse>;
  clearCoachAdvice: () => void;
}

let authSubscriptionCleanup: (() => void) | null = null;

function createUnsignedDemoJwt(user: AuthUser): string {
  const encodeBase64Url = (input: object) => {
    const json = JSON.stringify(input);
    const bytes = new TextEncoder().encode(json);
    const binary = Array.from(bytes, (byte) => String.fromCharCode(byte)).join('');
    const base64 = window.btoa(binary);
    return base64.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  };

  const nowSec = Math.floor(Date.now() / 1000);
  const header = encodeBase64Url({ alg: 'HS256', typ: 'JWT' });
  const payload = encodeBase64Url({
    sub: user.id,
    email: user.email,
    role: 'authenticated',
    user_metadata: {
      full_name: user.full_name,
      role: user.role,
      gender: user.gender,
    },
    iat: nowSec,
    exp: nowSec + 60 * 60 * 24,
    iss: 'ergopulse-local-demo',
  });

  return `${header}.${payload}.ergopulse-demo-signature`;
}

function createLocalDemoSession(): StoredDemoSession {
  const demoUser: AuthUser = {
    id: '00000000-0000-4000-8000-00000000d3m0',
    email: DEMO_EMAIL,
    full_name: 'Demo Mahasiswa ErgoPulse',
    role: 'mahasiswa',
    gender: 'L',
  };

  return {
    user: demoUser,
    accessToken: createUnsignedDemoJwt(demoUser),
    createdAt: new Date().toISOString(),
  };
}

export const useAppStore = create<AppState>((set) => ({
  user: null,
  accessToken: null,
  authProvider: null,
  isAuthInitializing: true,
  isAuthSubmitting: false,
  isDemoSubmitting: false,
  backendHealth: null,
  isCheckingHealth: false,

  postureStatus: 'IDLE',
  calibration: null,
  good_posture_pct: 100,
  slouch_count: 0,
  postureTotalSamples: 0,
  postureGoodSamples: 0,
  isAudioMuted: false,
  isSimulatedPostureMode: false,

  demoMode: false,
  timerState: {
    status: 'IDLE',
    targetDurationMs: FOCUS_DURATION_MS,
    accumulatedElapsedMs: 0,
    startedAtMs: null,
    sessionFocusElapsedMs: 0,
    snoozeCount: 0,
  },
  dailySittingMinutes: 0,
  dailyStreak: 0,
  lastActiveDate: null,
  lastFocusSession: null,

  coachAdvice: null,
  lastCoachRequest: null,
  isCoachLoading: false,
  coachOfflineFallbackUsed: false,
  coachError: null,

  initializeAuth: async () => {
    set({ isAuthInitializing: true });

    if (supabase && isSupabaseConfigured) {
      try {
        const { data, error } = await supabase.auth.getSession();

        if (!error && data.session?.user) {
          const authUser = mapSupabaseUserToAuthUser(data.session.user);
          const token = data.session.access_token;
          saveAccessToken(token);
          saveDemoSession(null);
          const cachedStreak = loadCachedStreak(authUser.id);

          set({
            user: authUser,
            accessToken: token,
            authProvider: 'supabase',
            dailySittingMinutes: loadDailySittingMinutes(authUser.id),
            dailyStreak: cachedStreak.daily_streak,
            lastActiveDate: cachedStreak.last_active_date,
            isAuthInitializing: false,
          });
        } else {
          const demoSession = getSavedDemoSession();
          if (demoSession) {
            saveAccessToken(demoSession.accessToken);
            const cachedStreak = loadCachedStreak(demoSession.user.id);
            set({
              user: demoSession.user,
              accessToken: demoSession.accessToken,
              authProvider: 'demo-local',
              dailySittingMinutes: loadDailySittingMinutes(demoSession.user.id),
              dailyStreak: cachedStreak.daily_streak,
              lastActiveDate: cachedStreak.last_active_date,
              isAuthInitializing: false,
            });
          } else {
            clearSavedAccessToken();
            set({
              user: null,
              accessToken: null,
              authProvider: null,
              isAuthInitializing: false,
            });
          }
        }

        if (!authSubscriptionCleanup) {
          const {
            data: { subscription },
          } = supabase.auth.onAuthStateChange((_event, session) => {
            if (session?.user) {
              const authUser = mapSupabaseUserToAuthUser(session.user);
              saveAccessToken(session.access_token);
              saveDemoSession(null);
              set({
                user: authUser,
                accessToken: session.access_token,
                authProvider: 'supabase',
              });
            } else {
              const demoSession = getSavedDemoSession();
              if (!demoSession) {
                clearSavedAccessToken();
                set({
                  user: null,
                  accessToken: null,
                  authProvider: null,
                });
              }
            }
          });
          authSubscriptionCleanup = () => subscription.unsubscribe();
        }
        return;
      } catch {
        // Jatuh ke mode pemulihan sesi demo lokal jika Supabase gagal diinisialisasi
      }
    }

    const demoSession = getSavedDemoSession();
    if (demoSession) {
      saveAccessToken(demoSession.accessToken);
      const cachedStreak = loadCachedStreak(demoSession.user.id);
      set({
        user: demoSession.user,
        accessToken: demoSession.accessToken,
        authProvider: 'demo-local',
        dailySittingMinutes: loadDailySittingMinutes(demoSession.user.id),
        dailyStreak: cachedStreak.daily_streak,
        lastActiveDate: cachedStreak.last_active_date,
        isAuthInitializing: false,
      });
      return;
    }

    clearSavedAccessToken();
    set({
      user: null,
      accessToken: null,
      authProvider: null,
      isAuthInitializing: false,
    });
  },

  loginWithEmail: async (values) => {
    if (!supabase || !isSupabaseConfigured) {
      return {
        ok: false,
        message:
          'Konfigurasi Supabase belum diisi di file .env. Gunakan Quick Demo Login untuk pengujian lokal.',
      };
    }

    set({ isAuthSubmitting: true });
    try {
      const { data, error } = await supabase.auth.signInWithPassword({
        email: values.email,
        password: values.password,
      });

      if (error || !data.session || !data.user) {
        return {
          ok: false,
          message: mapSupabaseAuthError(error?.message ?? 'Gagal masuk ke akun Anda.'),
        };
      }

      const authUser = mapSupabaseUserToAuthUser(data.user);
      saveDemoSession(null);
      saveAccessToken(data.session.access_token);

      set({
        user: authUser,
        accessToken: data.session.access_token,
        authProvider: 'supabase',
      });

      return {
        ok: true,
        message: `Selamat datang kembali, ${authUser.full_name}!`,
        provider: 'supabase',
      };
    } catch (error) {
      return {
        ok: false,
        message:
          error instanceof Error
            ? mapSupabaseAuthError(error.message)
            : 'Terjadi kesalahan saat masuk.',
      };
    } finally {
      set({ isAuthSubmitting: false });
    }
  },

  registerWithEmail: async (values) => {
    if (!supabase || !isSupabaseConfigured) {
      return {
        ok: false,
        message:
          'Konfigurasi Supabase belum diisi di file .env. Pendaftaran akun membutuhkan proyek Supabase aktif.',
      };
    }

    set({ isAuthSubmitting: true });
    try {
      const { data, error } = await supabase.auth.signUp({
        email: values.email,
        password: values.password,
        options: {
          data: {
            full_name: values.full_name,
            role: values.role,
            gender: values.gender ?? null,
          },
        },
      });

      if (error) {
        return {
          ok: false,
          message: mapSupabaseAuthError(error.message),
        };
      }

      if (data.session && data.user) {
        const authUser = mapSupabaseUserToAuthUser(data.user);
        saveDemoSession(null);
        saveAccessToken(data.session.access_token);

        set({
          user: authUser,
          accessToken: data.session.access_token,
          authProvider: 'supabase',
        });

        return {
          ok: true,
          message: `Akun ${authUser.full_name} berhasil dibuat dan langsung masuk.`,
          provider: 'supabase',
        };
      }

      return {
        ok: true,
        needsEmailConfirmation: true,
        message:
          'Pendaftaran berhasil! Silakan cek inbox email Anda untuk konfirmasi sebelum masuk.',
        provider: 'supabase',
      };
    } catch (error) {
      return {
        ok: false,
        message:
          error instanceof Error
            ? mapSupabaseAuthError(error.message)
            : 'Terjadi kesalahan saat mendaftarkan akun.',
      };
    } finally {
      set({ isAuthSubmitting: false });
    }
  },

  loginQuickDemo: async () => {
    set({ isDemoSubmitting: true });
    try {
      if (supabase && isSupabaseConfigured) {
        const loginAttempt = await supabase.auth.signInWithPassword({
          email: DEMO_EMAIL,
          password: DEMO_PASSWORD,
        });

        if (!loginAttempt.error && loginAttempt.data.session && loginAttempt.data.user) {
          const authUser = mapSupabaseUserToAuthUser(loginAttempt.data.user);
          saveDemoSession(null);
          saveAccessToken(loginAttempt.data.session.access_token);

          set({
            user: authUser,
            accessToken: loginAttempt.data.session.access_token,
            authProvider: 'supabase',
          });

          return {
            ok: true,
            message: 'Berhasil masuk ke akun Demo melalui Supabase Auth.',
            provider: 'supabase',
          };
        }

        const isMissingDemoAccount =
          loginAttempt.error?.message.toLowerCase().includes('invalid login credentials') ?? false;

        if (isMissingDemoAccount) {
          const signUpAttempt = await supabase.auth.signUp({
            email: DEMO_EMAIL,
            password: DEMO_PASSWORD,
            options: {
              data: {
                full_name: 'Demo Mahasiswa ErgoPulse',
                role: 'mahasiswa',
                gender: 'L',
              },
            },
          });

          if (!signUpAttempt.error && signUpAttempt.data.session && signUpAttempt.data.user) {
            const authUser = mapSupabaseUserToAuthUser(signUpAttempt.data.user);
            saveDemoSession(null);
            saveAccessToken(signUpAttempt.data.session.access_token);

            set({
              user: authUser,
              accessToken: signUpAttempt.data.session.access_token,
              authProvider: 'supabase',
            });

            return {
              ok: true,
              message: 'Akun Demo dibuat otomatis di Supabase dan berhasil masuk.',
              provider: 'supabase',
            };
          }
        }
      }

      const localDemo = createLocalDemoSession();
      saveDemoSession(localDemo);
      saveAccessToken(localDemo.accessToken);

      set({
        user: localDemo.user,
        accessToken: localDemo.accessToken,
        authProvider: 'demo-local',
      });

      return {
        ok: true,
        message: isSupabaseConfigured
          ? 'Masuk dengan Mode Demo Lokal (akun demo Supabase butuh konfirmasi email/seeding).'
          : 'Masuk dengan Mode Demo Lokal (.env Supabase belum dikonfigurasi).',
        provider: 'demo-local',
      };
    } catch {
      const localDemo = createLocalDemoSession();
      saveDemoSession(localDemo);
      saveAccessToken(localDemo.accessToken);

      set({
        user: localDemo.user,
        accessToken: localDemo.accessToken,
        authProvider: 'demo-local',
      });

      return {
        ok: true,
        message: 'Masuk dengan Mode Demo Lokal.',
        provider: 'demo-local',
      };
    } finally {
      set({ isDemoSubmitting: false });
    }
  },

  logout: async () => {
    if (supabase && isSupabaseConfigured) {
      try {
        await supabase.auth.signOut();
      } catch {
        // Tetap bersihkan state lokal meskipun signOut jaringan gagal
      }
    }

    saveDemoSession(null);
    clearSavedAccessToken();

    set({
      user: null,
      accessToken: null,
      authProvider: null,
      dailySittingMinutes: 0,
      dailyStreak: 0,
      lastActiveDate: null,
      lastFocusSession: null,
      coachAdvice: null,
      lastCoachRequest: null,
      isCoachLoading: false,
      coachOfflineFallbackUsed: false,
      coachError: null,
      timerState: {
        status: 'IDLE',
        targetDurationMs: FOCUS_DURATION_MS,
        accumulatedElapsedMs: 0,
        startedAtMs: null,
        sessionFocusElapsedMs: 0,
        snoozeCount: 0,
      },
      demoMode: false,
    });
  },

  checkHealth: async () => {
    set({ isCheckingHealth: true });
    const result = await checkBackendHealth();
    set({
      backendHealth: result,
      isCheckingHealth: false,
    });
    return result;
  },

  setPostureStatus: (status) => {
    set((state) => (state.postureStatus === status ? state : { postureStatus: status }));
  },

  setCalibration: (calibration) => {
    set({ calibration });
  },

  recordPostureSample: (isGood) => {
    set((state) => {
      const nextTotal = state.postureTotalSamples + 1;
      const nextGood = state.postureGoodSamples + (isGood ? 1 : 0);
      const nextPct = Number(((nextGood / nextTotal) * 100).toFixed(1));
      return {
        postureTotalSamples: nextTotal,
        postureGoodSamples: nextGood,
        good_posture_pct: nextPct,
      };
    });
  },

  incrementSlouchCount: () => {
    set((state) => ({ slouch_count: state.slouch_count + 1 }));
  },

  resetPostureMetrics: () => {
    set({
      postureStatus: 'IDLE',
      good_posture_pct: 100,
      slouch_count: 0,
      postureTotalSamples: 0,
      postureGoodSamples: 0,
    });
  },

  resetSessionPostureCounters: () => {
    set({
      good_posture_pct: 100,
      slouch_count: 0,
      postureTotalSamples: 0,
      postureGoodSamples: 0,
    });
  },

  toggleAudioMuted: () => {
    set((state) => ({ isAudioMuted: !state.isAudioMuted }));
  },

  setSimulatedPostureMode: (enabled) => {
    set({ isSimulatedPostureMode: enabled });
  },

  toggleDemoMode: () => {
    set((state) => {
      const nextDemoMode = !state.demoMode;
      const nextTargetMs = getFocusDurationMs(nextDemoMode);

      if (state.timerState.status === 'BREAK_ACTIVE') {
        return { demoMode: nextDemoMode };
      }

      return {
        demoMode: nextDemoMode,
        timerState: {
          status: 'IDLE',
          targetDurationMs: nextTargetMs,
          accumulatedElapsedMs: 0,
          startedAtMs: null,
          sessionFocusElapsedMs: 0,
          snoozeCount: 0,
        },
      };
    });
  },

  startTimer: () => {
    const now = Date.now();
    set((state) => {
      if (state.timerState.status === 'RUNNING' || state.timerState.status === 'BREAK_ACTIVE') {
        return state;
      }

      const targetMs =
        state.timerState.status === 'IDLE'
          ? getFocusDurationMs(state.demoMode)
          : state.timerState.targetDurationMs;

      return {
        timerState: {
          ...state.timerState,
          status: 'RUNNING',
          targetDurationMs: targetMs,
          startedAtMs: now,
        },
      };
    });
  },

  pauseTimer: () => {
    const now = Date.now();
    set((state) => {
      if (state.timerState.status !== 'RUNNING' || state.timerState.startedAtMs === null) {
        return state;
      }
      const deltaMs = Math.max(0, now - state.timerState.startedAtMs);
      return {
        timerState: {
          ...state.timerState,
          status: 'PAUSED',
          accumulatedElapsedMs: state.timerState.accumulatedElapsedMs + deltaMs,
          startedAtMs: null,
        },
      };
    });
  },

  resetTimer: () => {
    set((state) => ({
      timerState: {
        status: 'IDLE',
        targetDurationMs: getFocusDurationMs(state.demoMode),
        accumulatedElapsedMs: 0,
        startedAtMs: null,
        sessionFocusElapsedMs: 0,
        snoozeCount: 0,
      },
    }));
  },

  triggerActiveBreak: () => {
    const now = Date.now();
    set((state) => {
      if (state.timerState.status === 'BREAK_ACTIVE') {
        return state;
      }

      const runningDeltaMs =
        state.timerState.status === 'RUNNING' && state.timerState.startedAtMs !== null
          ? Math.max(0, now - state.timerState.startedAtMs)
          : 0;
      const totalCurrentSegmentMs = Math.min(
        state.timerState.targetDurationMs,
        state.timerState.accumulatedElapsedMs + runningDeltaMs,
      );

      return {
        timerState: {
          ...state.timerState,
          status: 'BREAK_ACTIVE',
          accumulatedElapsedMs: 0,
          startedAtMs: null,
          sessionFocusElapsedMs: state.timerState.sessionFocusElapsedMs + totalCurrentSegmentMs,
        },
      };
    });
  },

  snoozeActiveBreak: () => {
    let didSnooze = false;
    const now = Date.now();

    set((state) => {
      if (state.timerState.snoozeCount >= MAX_SNOOZE_PER_SESSION) {
        return state;
      }
      didSnooze = true;
      return {
        timerState: {
          ...state.timerState,
          status: 'RUNNING',
          targetDurationMs: getSnoozeDurationMs(state.demoMode),
          accumulatedElapsedMs: 0,
          startedAtMs: now,
          snoozeCount: state.timerState.snoozeCount + 1,
        },
      };
    });

    return didSnooze;
  },

  completeFocusSession: (session, addedSittingMinutes) => {
    set((state) => {
      const nextSitting = state.dailySittingMinutes + Math.max(0, addedSittingMinutes);
      const nextStreak = session.break_completed
        ? Math.max(state.dailyStreak, session.streak.daily_streak)
        : state.dailyStreak;
      const nextLastActive = session.break_completed
        ? session.streak.last_active_date ?? state.lastActiveDate
        : state.lastActiveDate;

      if (state.user?.id) {
        saveDailySittingMinutes(state.user.id, nextSitting);
        saveCachedStreak(state.user.id, nextStreak, nextLastActive);
      }

      return {
        lastFocusSession: session,
        dailySittingMinutes: nextSitting,
        dailyStreak: nextStreak,
        lastActiveDate: nextLastActive,
        good_posture_pct: 100,
        slouch_count: 0,
        postureTotalSamples: 0,
        postureGoodSamples: 0,
        timerState: {
          status: 'IDLE',
          targetDurationMs: getFocusDurationMs(state.demoMode),
          accumulatedElapsedMs: 0,
          startedAtMs: null,
          sessionFocusElapsedMs: 0,
          snoozeCount: 0,
        },
      };
    });
  },

  requestCoachAdvice: async (input) => {
    const cleanInput = sanitizeCoachRequest(input);
    set((state) => ({
      isCoachLoading: true,
      coachError: null,
      lastCoachRequest: cleanInput,
      coachAdvice:
        state.coachAdvice?.source === 'red_flag_gate' && !isCoachRedFlag(cleanInput)
          ? null
          : state.coachAdvice,
    }));

    try {
      const advice = await fetchAiCoachAdvice(cleanInput);
      set({
        coachAdvice: advice,
        isCoachLoading: false,
        coachOfflineFallbackUsed: false,
        coachError: null,
      });
      return advice;
    } catch (error) {
      const localAdvice = buildLocalCoachFallback(cleanInput);
      const currentProvider = useAppStore.getState().authProvider;

      if (currentProvider === 'demo-local') {
        set({
          coachAdvice: localAdvice,
          isCoachLoading: false,
          coachOfflineFallbackUsed: true,
          coachError: null,
        });
        return localAdvice;
      }

      const errorMessage =
        error instanceof ApiClientError
          ? error.message
          : 'Server AI Coach belum merespons. Menampilkan analisis lokal sementara.';

      toast.error(errorMessage);
      set({
        coachAdvice: localAdvice,
        isCoachLoading: false,
        coachOfflineFallbackUsed: true,
        coachError: errorMessage,
      });
      return localAdvice;
    }
  },

  clearCoachAdvice: () => {
    set({
      coachAdvice: null,
      lastCoachRequest: null,
      isCoachLoading: false,
      coachOfflineFallbackUsed: false,
      coachError: null,
    });
  },
}));

import { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  CheckCircle2,
  Clock,
  Flame,
  Loader2,
  SkipForward,
  Sparkles,
} from 'lucide-react';
import { toast } from 'sonner';
import { BreakAlertHero } from '@/components/BreakAlertHero';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { ApiClientError, createFocusSession } from '@/lib/api';
import { playBreakBellChime, unlockAudioContext } from '@/lib/audioAlert';
import { cn } from '@/lib/utils';
import { useAppStore } from '@/stores/useAppStore';
import { useLbpStore } from '@/stores/useLbpStore';
import type { FocusSessionResponse } from '@/types';
import {
  ACTIVE_BREAK_MOVEMENTS,
  DEFAULT_BREAK_STRETCH_MINUTES,
  formatCountdown,
  getBreakStepDurationMs,
  MAX_SNOOZE_PER_SESSION,
} from '@/utils/focusTimer';
import { resolveOwnAssessment } from '@/utils/lbpValidation';

export function ActiveBreakModal() {
  const user = useAppStore((state) => state.user);
  const authProvider = useAppStore((state) => state.authProvider);
  const demoMode = useAppStore((state) => state.demoMode);
  const timerState = useAppStore((state) => state.timerState);
  const goodPosturePct = useAppStore((state) => state.good_posture_pct);
  const slouchCount = useAppStore((state) => state.slouch_count);
  const dailyStreak = useAppStore((state) => state.dailyStreak);
  const isAudioMuted = useAppStore((state) => state.isAudioMuted);

  const snoozeActiveBreak = useAppStore((state) => state.snoozeActiveBreak);
  const completeFocusSession = useAppStore((state) => state.completeFocusSession);
  const requestCoachAdvice = useAppStore((state) => state.requestCoachAdvice);

  const isOpen = timerState.status === 'BREAK_ACTIVE';
  const stepDurationMs = getBreakStepDurationMs(demoMode);

  const [viewStage, setViewStage] = useState<'alert' | 'stretching'>('alert');
  const [stepIndex, setStepIndex] = useState(0);
  const [stepRemainingMs, setStepRemainingMs] = useState(stepDurationMs);
  const [allStepsCompleted, setAllStepsCompleted] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);

  const stepStartMsRef = useRef<number>(Date.now());

  // Reset ke layar Breaktime Alert setiap kali Active Break terbuka
  useEffect(() => {
    if (!isOpen) return;
    setViewStage('alert');
    setStepIndex(0);
    setAllStepsCompleted(false);
    setSubmitError(null);
    stepStartMsRef.current = Date.now();
    setStepRemainingMs(getBreakStepDurationMs(useAppStore.getState().demoMode));
  }, [isOpen]);

  // Timer mundur berbasis Date.now() baru berjalan setelah pengguna masuk tahap peregangan
  useEffect(() => {
    if (!isOpen || viewStage !== 'stretching' || allStepsCompleted) return;

    const currentStepDuration = getBreakStepDurationMs(demoMode);
    stepStartMsRef.current = Date.now();
    setStepRemainingMs(currentStepDuration);

    const tick = () => {
      const elapsed = Math.max(0, Date.now() - stepStartMsRef.current);
      const remaining = Math.max(0, currentStepDuration - elapsed);
      setStepRemainingMs(remaining);

      if (remaining === 0) {
        if (stepIndex < ACTIVE_BREAK_MOVEMENTS.length - 1) {
          playBreakBellChime(useAppStore.getState().isAudioMuted);
          setStepIndex((prev) => prev + 1);
        } else {
          playBreakBellChime(useAppStore.getState().isAudioMuted);
          setAllStepsCompleted(true);
        }
      }
    };

    const intervalId = window.setInterval(tick, 150);
    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        tick();
      }
    };
    document.addEventListener('visibilitychange', handleVisibility);

    return () => {
      window.clearInterval(intervalId);
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, [allStepsCompleted, demoMode, isOpen, stepIndex, viewStage]);

  const submitSessionToApi = useCallback(
    async (breakCompleted: boolean) => {
      if (isSubmitting) return;
      setIsSubmitting(true);
      setSubmitError(null);

      const state = useAppStore.getState();
      const durationMin = Math.round(state.timerState.sessionFocusElapsedMs / 60_000);
      const stretchMinutes = breakCompleted ? DEFAULT_BREAK_STRETCH_MINUTES : 0;

      const payload = {
        duration_min: durationMin,
        good_posture_pct: state.good_posture_pct,
        slouch_count: state.slouch_count,
        break_completed: breakCompleted,
        stretch_minutes: stretchMinutes,
      };

      try {
        const saved = await createFocusSession(payload);
        completeFocusSession(saved, durationMin);

        const latestAssessment = resolveOwnAssessment(
          useLbpStore.getState().latestAssessment,
          user?.id,
        );
        const sittingHours =
          latestAssessment?.sitting_hours ??
          Number(
            Math.min(
              24,
              (state.dailySittingMinutes + durationMin) / 60,
            ).toFixed(1),
          );

        void requestCoachAdvice({
          sitting_hours: sittingHours,
          good_posture_pct: saved.good_posture_pct,
          slouch_count: saved.slouch_count,
          pain_scale: latestAssessment?.pain_scale ?? 0,
          weekly_met: latestAssessment?.ipaq_met ?? 0,
          has_red_flag_symptoms: Boolean(
            latestAssessment?.has_red_flag_symptoms || latestAssessment?.is_red_flag,
          ),
        });

        if (breakCompleted) {
          toast.success(
            `Active Break selesai! Daily streak Anda: ${saved.streak.daily_streak} hari.`,
          );
        } else {
          toast.info('Sesi fokus tersimpan. Jangan lupa sempatkan peregangan berikutnya.');
        }
      } catch (error) {
        // Fallback khusus Mode Demo Lokal bila user menguji tanpa Supabase Auth & Backend
        if (authProvider === 'demo-local') {
          const todayIso = new Date().toISOString().slice(0, 10);
          const localFallback: FocusSessionResponse = {
            id: `demo-session-${Date.now()}`,
            user_id: user?.id ?? 'demo-local',
            duration_min: durationMin,
            good_posture_pct: Number(state.good_posture_pct.toFixed(2)),
            slouch_count: state.slouch_count,
            break_completed: breakCompleted,
            stretch_minutes: stretchMinutes,
            created_at: new Date().toISOString(),
            streak: {
              daily_streak: breakCompleted ? Math.max(1, dailyStreak || 1) : dailyStreak,
              last_active_date: breakCompleted ? todayIso : state.lastActiveDate,
              streak_updated: breakCompleted,
            },
          };
          completeFocusSession(localFallback, durationMin);

          const latestAssessment = resolveOwnAssessment(
            useLbpStore.getState().latestAssessment,
            user?.id,
          );
          const sittingHours =
            latestAssessment?.sitting_hours ??
            Number(
              Math.min(
                24,
                (state.dailySittingMinutes + durationMin) / 60,
              ).toFixed(1),
            );

          void requestCoachAdvice({
            sitting_hours: sittingHours,
            good_posture_pct: localFallback.good_posture_pct,
            slouch_count: localFallback.slouch_count,
            pain_scale: latestAssessment?.pain_scale ?? 0,
            weekly_met: latestAssessment?.ipaq_met ?? 0,
            has_red_flag_symptoms: Boolean(
              latestAssessment?.has_red_flag_symptoms || latestAssessment?.is_red_flag,
            ),
          });

          toast.success(
            breakCompleted
              ? 'Active Break selesai (tersimpan di Mode Demo Lokal).'
              : 'Sesi fokus dicatat di Mode Demo Lokal.',
          );
          return;
        }

        const message =
          error instanceof ApiClientError
            ? error.message
            : 'Gagal menyimpan sesi fokus ke FastAPI. Periksa koneksi server lalu coba lagi.';
        setSubmitError(message);
        toast.error(message);
      } finally {
        setIsSubmitting(false);
      }
    },
    [authProvider, completeFocusSession, dailyStreak, isSubmitting, requestCoachAdvice, user?.id],
  );

  const handleSnooze = async () => {
    await unlockAudioContext();
    const ok = snoozeActiveBreak();
    if (!ok) {
      toast.warning('Penundaan maksimal 1x per sesi fokus sudah terpakai.');
      return;
    }
    toast.info(
      demoMode
        ? 'Active Break ditunda 10 detik (Demo Mode).'
        : 'Active Break ditunda 5 menit (maksimal 1x).',
    );
  };

  if (!isOpen) return null;

  const currentMovement = ACTIVE_BREAK_MOVEMENTS[stepIndex] ?? ACTIVE_BREAK_MOVEMENTS[0];
  const sessionMinutesPreview = Math.round(timerState.sessionFocusElapsedMs / 60_000);
  const snoozeExhausted = timerState.snoozeCount >= MAX_SNOOZE_PER_SESSION;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="active-break-title"
      className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-[#162A25]/85 p-4 backdrop-blur-md"
    >
      <div
        className={cn(
          'my-auto w-full rounded-2xl border border-line bg-canvas p-6 shadow-2xl animate-in fade-in zoom-in-95 duration-300 sm:p-8',
          viewStage === 'alert' ? 'max-w-5xl' : 'max-w-3xl',
        )}
      >
        {viewStage === 'alert' ? (
          <>
            <BreakAlertHero
              demoMode={demoMode}
              dailyStreak={dailyStreak}
              sessionMinutes={sessionMinutesPreview}
              goodPosturePct={goodPosturePct}
              slouchCount={slouchCount}
              snoozeExhausted={snoozeExhausted}
              isSubmitting={isSubmitting}
              onStartStretching={() => {
                setStepIndex(0);
                setAllStepsCompleted(false);
                setViewStage('stretching');
              }}
              onSnooze={() => void handleSnooze()}
              onSkipBreak={() => void submitSessionToApi(false)}
            />

            {submitError && (
              <div className="mt-4 flex items-start gap-2.5 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-700">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
                <div>
                  <p className="font-semibold">Gagal menyimpan sesi ke server</p>
                  <p className="mt-0.5">{submitError}</p>
                </div>
              </div>
            )}
          </>
        ) : (
          <>
            {/* Header Modal Peregangan */}
            <div className="flex flex-col gap-3 border-b border-line pb-5 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setViewStage('alert')}
                    className="inline-flex items-center gap-1 rounded-full border border-line bg-surface px-2.5 py-1 text-xs font-medium text-ink-secondary transition-colors hover:bg-mint-tint hover:text-ink"
                  >
                    <ArrowLeft className="h-3 w-3" />
                    Ringkasan Alert
                  </button>
                  <Badge>
                    <Sparkles className="h-3.5 w-3.5" />
                    Active Break • Peregangan Terpandu
                  </Badge>
                  {demoMode && (
                    <Badge variant="warning">
                      Demo Mode (5 dtk/gerakan)
                    </Badge>
                  )}
                </div>
                <h2 id="active-break-title" className="mt-2 text-2xl font-semibold text-slate-900">
                  Waktunya Mengistirahatkan Tulang Belakang
                </h2>
              </div>

              <div className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2">
                <Flame className="h-4 w-4 text-emerald-600" />
                <div className="text-xs">
                  <span className="block text-emerald-700">Daily Streak</span>
                  <span className="font-bold tabular-nums text-emerald-950">{dailyStreak} hari</span>
                </div>
              </div>
            </div>

        {/* Stepper 3 Gerakan */}
        <div className="mt-5 grid grid-cols-3 gap-2">
          {ACTIVE_BREAK_MOVEMENTS.map((movement, idx) => {
            const isDone = allStepsCompleted || idx < stepIndex;
            const isCurrent = !allStepsCompleted && idx === stepIndex;

            return (
              <button
                key={movement.id}
                type="button"
                onClick={() => {
                  setAllStepsCompleted(false);
                  setStepIndex(idx);
                }}
                className={cn(
                  'flex items-center gap-2 rounded-xl border px-3 py-2 text-left text-xs transition-colors',
                  isCurrent
                    ? 'border-teal-600 bg-teal-50 text-teal-900'
                    : isDone
                      ? 'border-emerald-200 bg-emerald-50/70 text-emerald-800'
                      : 'border-slate-200 bg-slate-50 text-slate-500 hover:bg-slate-100',
                )}
              >
                <span
                  className={cn(
                    'flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-[11px] font-bold tabular-nums',
                    isCurrent
                      ? 'bg-teal-600 text-white'
                      : isDone
                        ? 'bg-emerald-600 text-white'
                        : 'bg-slate-200 text-slate-600',
                  )}
                >
                  {isDone ? '✓' : idx + 1}
                </span>
                <span className="truncate font-medium">{movement.title}</span>
              </button>
            );
          })}
        </div>

        {/* Konten Utama Gerakan */}
        <div className="mt-6 grid grid-cols-1 items-center gap-6 rounded-2xl border border-slate-200/80 bg-slate-50/60 p-5 md:grid-cols-12">
          <div className="flex justify-center md:col-span-5">
            <img
              src={currentMovement.svgSrc}
              alt={currentMovement.title}
              className="h-44 w-full max-w-[240px] rounded-2xl border border-teal-100 bg-white object-contain p-2 shadow-sm"
            />
          </div>

          <div className="space-y-4 md:col-span-7">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <p className="text-xs font-medium uppercase tracking-wider text-teal-700">
                  Gerakan {stepIndex + 1} dari {ACTIVE_BREAK_MOVEMENTS.length} •{' '}
                  {currentMovement.subtitle}
                </p>
                <h3 className="mt-0.5 text-xl font-semibold text-slate-900">
                  {currentMovement.title}
                </h3>
              </div>

              <div className="rounded-xl border border-teal-200 bg-teal-50 px-3.5 py-2 text-center">
                <span className="block text-[10px] font-medium uppercase text-teal-700">
                  Sisa Waktu
                </span>
                <span className="text-2xl font-bold tabular-nums text-teal-900">
                  {allStepsCompleted ? '00:00' : formatCountdown(stepRemainingMs)}
                </span>
              </div>
            </div>

            <p className="text-sm leading-relaxed text-slate-600">{currentMovement.instruction}</p>

            {allStepsCompleted ? (
              <div className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs font-medium text-emerald-800">
                <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
                Ketiga gerakan peregangan selesai! Tekan &ldquo;Selesai Break&rdquo; untuk
                menyimpan sesi dan memperbarui streak Anda.
              </div>
            ) : (
              <div className="flex items-center justify-between text-xs text-slate-500">
                <span className="flex items-center gap-1.5">
                  <Clock className="h-3.5 w-3.5 text-teal-600" />
                  Otomatis lanjut ke gerakan berikutnya ({isAudioMuted ? 'suara bisu' : 'chime aktif'})
                </span>
                {stepIndex < ACTIVE_BREAK_MOVEMENTS.length - 1 && (
                  <button
                    type="button"
                    onClick={() => setStepIndex((prev) => prev + 1)}
                    className="inline-flex items-center gap-1 font-medium text-teal-600 hover:text-teal-700"
                  >
                    Lanjut sekarang
                    <SkipForward className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
            )}
          </div>
        </div>

        {/* Ringkasan Payload Sesi yang Akan Dikirim */}
        <div className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-4">
          <div className="rounded-xl border border-slate-200/80 bg-slate-50/70 p-3">
            <p className="text-xs text-slate-500">Durasi Fokus</p>
            <p className="mt-0.5 text-sm font-semibold tabular-nums text-slate-900">
              {sessionMinutesPreview} menit
            </p>
          </div>
          <div className="rounded-xl border border-slate-200/80 bg-slate-50/70 p-3">
            <p className="text-xs text-slate-500">Postur Baik</p>
            <p className="mt-0.5 text-sm font-semibold tabular-nums text-emerald-700">
              {goodPosturePct.toFixed(1)}%
            </p>
          </div>
          <div className="rounded-xl border border-slate-200/80 bg-slate-50/70 p-3">
            <p className="text-xs text-slate-500">Bungkuk</p>
            <p className="mt-0.5 text-sm font-semibold tabular-nums text-slate-900">
              {slouchCount}x
            </p>
          </div>
          <div className="rounded-xl border border-slate-200/80 bg-slate-50/70 p-3">
            <p className="text-xs text-slate-500">Peregangan</p>
            <p className="mt-0.5 text-sm font-semibold tabular-nums text-teal-700">
              +{DEFAULT_BREAK_STRETCH_MINUTES} menit
            </p>
          </div>
        </div>

        {submitError && (
          <div className="mt-4 flex items-start gap-2.5 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-700">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
            <div>
              <p className="font-semibold">Gagal menyimpan sesi ke server</p>
              <p className="mt-0.5">{submitError}</p>
            </div>
          </div>
        )}

        {/* Footer Aksi */}
        <div className="mt-6 flex flex-col-reverse gap-2.5 border-t border-slate-100 pt-5 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              variant="outline"
              disabled={snoozeExhausted || isSubmitting}
              onClick={() => void handleSnooze()}
            >
              <Clock className="h-4 w-4" />
              {snoozeExhausted
                ? 'Tunda 5 Menit (Sudah Dipakai)'
                : demoMode
                  ? 'Tunda 5 Menit (10 dtk Demo)'
                  : 'Tunda 5 Menit (Maks 1x)'}
            </Button>

            <Button
              type="button"
              variant="ghost"
              disabled={isSubmitting}
              onClick={() => void submitSessionToApi(false)}
            >
              Lewati Break
            </Button>
          </div>

          <Button
            type="button"
            size="lg"
            disabled={isSubmitting}
            onClick={() => void submitSessionToApi(true)}
          >
            {isSubmitting ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                Menyimpan Sesi...
              </>
            ) : (
              <>
                <CheckCircle2 className="h-4 w-4" />
                Selesai Break
              </>
            )}
          </Button>
        </div>
          </>
        )}
      </div>
    </div>
  );
}

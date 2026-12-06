import { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Loader2,
  Pause,
  Play,
  RotateCcw,
  Sparkles,
  X,
} from 'lucide-react';
import { toast } from 'sonner';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Progress } from '@/components/ui/progress';
import { ApiClientError, createExerciseLog } from '@/lib/api';
import { playBreakBellChime, unlockAudioContext } from '@/lib/audioAlert';
import { cn } from '@/lib/utils';
import { useAppStore } from '@/stores/useAppStore';
import { useExerciseStore } from '@/stores/useExerciseStore';
import { formatCountdown } from '@/utils/focusTimer';
import {
  buildLocalExerciseLog,
  defaultWeeklyProgress,
  estimateMetMinutes,
  formatMetValue,
  getExerciseDurationMs,
  type MicroExercise,
} from '@/utils/microExercise';

type PlayerPhase = 'ready' | 'running' | 'paused' | 'completed';

interface ExercisePlayerModalProps {
  exercise: MicroExercise;
  onClose: () => void;
}

export function ExercisePlayerModal({ exercise, onClose }: ExercisePlayerModalProps) {
  const demoMode = useAppStore((state) => state.demoMode);
  const user = useAppStore((state) => state.user);
  const authProvider = useAppStore((state) => state.authProvider);
  const saveLog = useExerciseStore((state) => state.saveLog);

  // Durasi program dibekukan saat modal dibuka agar Demo Mode tidak mereset timer di tengah sesi.
  const [targetMs] = useState(() => getExerciseDurationMs(exercise.durationMin, demoMode));
  const [phase, setPhase] = useState<PlayerPhase>('ready');
  const [remainingMs, setRemainingMs] = useState(targetMs);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);

  const startedAtRef = useRef<number | null>(null);
  const accumulatedMsRef = useRef(0);
  const isSubmittingRef = useRef(false);

  // Timer mundur berbasis Date.now() agar tetap akurat walau browser men-throttle interval.
  useEffect(() => {
    if (phase !== 'running') return;

    const tick = () => {
      if (startedAtRef.current === null) {
        startedAtRef.current = Date.now();
      }
      const elapsed = accumulatedMsRef.current + Math.max(0, Date.now() - startedAtRef.current);
      const remaining = Math.max(0, targetMs - elapsed);
      setRemainingMs(remaining);
      if (remaining === 0) {
        setPhase('completed');
      }
    };

    const intervalId = window.setInterval(tick, 200);
    const handleVisibility = () => {
      if (document.visibilityState === 'visible') tick();
    };
    document.addEventListener('visibilitychange', handleVisibility);

    return () => {
      window.clearInterval(intervalId);
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, [phase, targetMs]);

  // Chime lembut saat program selesai (mengikuti pola Active Break).
  useEffect(() => {
    if (phase === 'completed') {
      playBreakBellChime(useAppStore.getState().isAudioMuted);
    }
  }, [phase]);

  // Escape menutup modal selama tidak sedang menyimpan.
  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !isSubmittingRef.current) onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onClose]);

  const handleStart = () => {
    if (phase !== 'ready') return;
    void unlockAudioContext();
    startedAtRef.current = Date.now();
    setPhase('running');
  };

  const handlePause = () => {
    if (phase !== 'running' || startedAtRef.current === null) return;
    accumulatedMsRef.current += Math.max(0, Date.now() - startedAtRef.current);
    startedAtRef.current = null;
    setPhase('paused');
  };

  const handleResume = () => {
    if (phase !== 'paused') return;
    startedAtRef.current = Date.now();
    setPhase('running');
  };

  const handleReset = () => {
    accumulatedMsRef.current = 0;
    startedAtRef.current = null;
    setRemainingMs(targetMs);
    setPhase('ready');
  };

  /**
   * Durasi yang dicatat = durasi program penuh (5-15 menit); Demo Mode hanya
   * mempercepat timer, bukan memotong catatan latihan (backend menerima 1-60 menit).
   */
  const submitLog = useCallback(async () => {
    if (isSubmittingRef.current) return;
    isSubmittingRef.current = true;
    setIsSubmitting(true);
    setSubmitError(null);

    const durationMin = exercise.durationMin;

    try {
      const log = await createExerciseLog({ exercise_id: exercise.id, duration_min: durationMin });
      saveLog(log);
      toast.success(
        `Latihan selesai! +${formatMetValue(log.met_minutes)} MET-menit. Total mingguan: ${formatMetValue(log.weekly.weekly_met)}/${log.weekly.weekly_met_target}.`,
      );
      onClose();
      return;
    } catch (error) {
      // Fallback khusus Mode Demo Lokal (pola ActiveBreakModal) saat backend tidak tersedia.
      if (authProvider !== 'demo-local') {
        const message =
          error instanceof ApiClientError
            ? error.message
            : 'Gagal menyimpan log latihan ke FastAPI. Periksa koneksi server lalu coba lagi.';
        setSubmitError(message);
        toast.error(message);
        return;
      }

      const previous = useExerciseStore.getState().lastLog;
      const ownedPrevious = previous && previous.user_id === user?.id ? previous : null;
      const localLog = buildLocalExerciseLog({
        exercise,
        durationMin,
        userId: user?.id ?? 'demo-local',
        previousWeekly: ownedPrevious?.weekly ?? defaultWeeklyProgress(),
        previousStreak: ownedPrevious?.streak ?? null,
      });
      saveLog(localLog);
      toast.success(
        `Latihan selesai (Mode Demo Lokal): +${formatMetValue(localLog.met_minutes)} MET-menit. Total mingguan: ${formatMetValue(localLog.weekly.weekly_met)}/${localLog.weekly.weekly_met_target}.`,
      );
      onClose();
    } finally {
      isSubmittingRef.current = false;
      setIsSubmitting(false);
    }
  }, [authProvider, exercise, onClose, saveLog, user?.id]);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="exercise-player-title"
      className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-teal-950/90 p-4 backdrop-blur-md"
    >
      <div className="my-auto w-full max-w-xl rounded-2xl border border-teal-200/40 bg-white p-6 shadow-xl sm:p-8">
        {/* Header Modal */}
        <div className="flex items-start justify-between gap-3">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <Badge>
                <Sparkles className="h-3.5 w-3.5" />
                Micro-Exercise
              </Badge>
              <Badge variant="success">{exercise.met.toFixed(1)} MET</Badge>
              {demoMode && (
                <Badge className="border-violet-200 bg-violet-50 text-violet-700">
                  Demo Mode • 15 dtk
                </Badge>
              )}
            </div>
            <h2 id="exercise-player-title" className="mt-2 text-xl font-semibold text-slate-900">
              {exercise.name}
            </h2>
            <p className="mt-1 text-sm leading-relaxed text-slate-600">{exercise.description}</p>
          </div>

          <button
            type="button"
            onClick={onClose}
            disabled={isSubmitting}
            aria-label="Tutup pemutar latihan"
            className="rounded-xl p-1.5 text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-600 disabled:opacity-50"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Timer Program */}
        <div className="mt-6 rounded-2xl border border-slate-200/80 bg-slate-50/60 p-5 text-center">
          <p className="text-xs font-medium uppercase tracking-wider text-teal-700">
            {phase === 'completed' ? 'Program Selesai' : 'Sisa Waktu Program'}
          </p>
          <p
            className={cn(
              'mt-1 text-5xl font-bold tracking-tight tabular-nums',
              phase === 'completed' ? 'text-emerald-600' : 'text-slate-900',
            )}
          >
            {formatCountdown(remainingMs)}
          </p>
          <Progress
            value={((targetMs - remainingMs) / targetMs) * 100}
            className="mt-4"
            indicatorClassName={phase === 'completed' ? 'bg-emerald-500' : undefined}
          />
          <p className="mt-2 text-xs tabular-nums text-slate-500">
            Program {exercise.durationMin} menit • +
            {estimateMetMinutes(exercise.durationMin, exercise.met)} MET-menit
          </p>
          {demoMode && (
            <p className="mt-1 text-xs text-slate-500">
              Demo Mode mempercepat timer menjadi 15 detik; durasi tercatat tetap{' '}
              {exercise.durationMin} menit.
            </p>
          )}
        </div>

        {/* Panduan Gerakan */}
        <ol className="mt-5 space-y-2">
          {exercise.steps.map((step, index) => (
            <li
              key={step}
              className="flex items-start gap-2.5 rounded-xl border border-slate-200/80 bg-slate-50/70 px-3.5 py-2.5 text-sm text-slate-600"
            >
              <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-teal-600 text-[11px] font-bold tabular-nums text-white">
                {index + 1}
              </span>
              <span className="leading-relaxed">{step}</span>
            </li>
          ))}
        </ol>

        {phase === 'completed' && (
          <div className="mt-5 flex items-start gap-2.5 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs text-emerald-800">
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
            <div>
              <p className="font-semibold">Latihan selesai. Hebat!</p>
              <p className="mt-0.5">
                Tekan &ldquo;Simpan Log Latihan&rdquo; untuk menambahkan +
                {estimateMetMinutes(exercise.durationMin, exercise.met)} MET-menit ke progres
                mingguan Anda.
              </p>
            </div>
          </div>
        )}

        {submitError && (
          <div className="mt-4 flex items-start gap-2.5 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-700">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
            <div>
              <p className="font-semibold">Gagal menyimpan log latihan</p>
              <p className="mt-0.5">{submitError}</p>
            </div>
          </div>
        )}

        {/* Footer Aksi */}
        <div className="mt-6 flex flex-col-reverse gap-2.5 border-t border-slate-100 pt-5 sm:flex-row sm:items-center sm:justify-between">
          <Button type="button" variant="ghost" disabled={isSubmitting} onClick={onClose}>
            Batalkan
          </Button>

          <div className="flex items-center justify-end gap-2">
            {phase === 'running' && (
              <Button type="button" variant="outline" onClick={handlePause}>
                <Pause className="h-4 w-4" />
                Jeda
              </Button>
            )}
            {(phase === 'paused' || phase === 'completed') && (
              <Button type="button" variant="outline" disabled={isSubmitting} onClick={handleReset}>
                <RotateCcw className="h-4 w-4" />
                Ulangi
              </Button>
            )}
            {phase === 'ready' && (
              <Button type="button" size="lg" onClick={handleStart}>
                <Play className="h-4 w-4" />
                Mulai Latihan
              </Button>
            )}
            {phase === 'paused' && (
              <Button type="button" size="lg" onClick={handleResume}>
                <Play className="h-4 w-4" />
                Lanjutkan
              </Button>
            )}
            {phase === 'completed' && (
              <Button
                type="button"
                size="lg"
                disabled={isSubmitting}
                onClick={() => void submitLog()}
              >
                {isSubmitting ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    Menyimpan...
                  </>
                ) : (
                  <>
                    <CheckCircle2 className="h-4 w-4" />
                    Simpan Log Latihan
                  </>
                )}
              </Button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

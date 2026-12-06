import {
  AlertCircle,
  Dumbbell,
  Lock,
  MonitorCheck,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Stethoscope,
} from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { cn } from '@/lib/utils';
import { useAppStore } from '@/stores/useAppStore';
import type { CoachRequest } from '@/types';
import {
  RED_FLAG_LOCKED_EXERCISE,
  buildRedFlagCoachResponse,
  isCoachRedFlag,
} from '@/utils/coachFallback';

interface AiCoachCardProps {
  /** Ringkasan angka default saat tombol manual diklik dari kondisi empty state. */
  defaultRequest: CoachRequest;
}

function CoachSkeleton() {
  return (
    <div className="space-y-3" aria-busy="true" aria-label="Memuat saran AI Ergonomic Coach">
      {[0, 1, 2].map((item) => (
        <div
          key={item}
          className="animate-pulse space-y-2 rounded-xl border border-teal-200/70 bg-white/80 p-3.5"
        >
          <div className="h-3.5 w-36 rounded bg-teal-200/70" />
          <div className="h-3 w-full rounded bg-slate-200" />
          <div className="h-3 w-5/6 rounded bg-slate-200" />
        </div>
      ))}
    </div>
  );
}

export function AiCoachCard({ defaultRequest }: AiCoachCardProps) {
  const coachAdvice = useAppStore((state) => state.coachAdvice);
  const lastCoachRequest = useAppStore((state) => state.lastCoachRequest);
  const isCoachLoading = useAppStore((state) => state.isCoachLoading);
  const coachOfflineFallbackUsed = useAppStore((state) => state.coachOfflineFallbackUsed);
  const coachError = useAppStore((state) => state.coachError);
  const requestCoachAdvice = useAppStore((state) => state.requestCoachAdvice);

  const isRedFlag =
    isCoachRedFlag(defaultRequest) ||
    isCoachRedFlag(lastCoachRequest) ||
    coachAdvice?.source === 'red_flag_gate';

  const redFlagSourceRequest = isCoachRedFlag(defaultRequest)
    ? defaultRequest
    : (lastCoachRequest ?? defaultRequest);

  const displayedAdvice = isRedFlag
    ? coachAdvice?.source === 'red_flag_gate'
      ? coachAdvice
      : buildRedFlagCoachResponse(redFlagSourceRequest)
    : coachAdvice;

  const displayedContext = isRedFlag ? redFlagSourceRequest : lastCoachRequest;

  const handleRequestAdvice = () => {
    const payload = lastCoachRequest ?? defaultRequest;
    void requestCoachAdvice(payload);
  };

  const handleRefreshWithLatest = () => {
    void requestCoachAdvice(defaultRequest);
  };

  return (
    <Card className={cn(isRedFlag ? 'border-rose-300 bg-rose-50/60' : 'border-teal-200 bg-teal-50/50')}>
      <CardHeader className="pb-4">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              {isRedFlag ? (
                <ShieldAlert className="h-5 w-5 text-rose-600" />
              ) : (
                <Sparkles className="h-5 w-5 text-teal-600" />
              )}
              <CardTitle>AI Ergonomic Coach</CardTitle>
            </div>
            <CardDescription>
              {isRedFlag
                ? 'Mode pengaman medis aktif — prioritas istirahat dan konsultasi profesional.'
                : 'Evaluasi postur dan rekomendasi perbaikan meja personal dari sesi Anda.'}
            </CardDescription>
          </div>

          {!isCoachLoading && displayedAdvice && (
            isRedFlag || displayedAdvice.source === 'red_flag_gate' ? (
              <Badge
                variant="danger"
                className="border-rose-700 bg-rose-600 font-semibold text-white shadow-sm"
              >
                <ShieldAlert className="h-3 w-3" />
                Red-Flag Safety Gate
              </Badge>
            ) : (
              <Badge variant={displayedAdvice.source === 'ai' ? 'default' : 'neutral'}>
                {displayedAdvice.source === 'ai' ? (
                  <>
                    <Sparkles className="h-3 w-3" />
                    AI Coach (LLM)
                  </>
                ) : (
                  <>
                    <ShieldCheck className="h-3 w-3" />
                    {coachOfflineFallbackUsed ? 'Fallback Lokal' : 'Rule-Based Fallback'}
                  </>
                )}
              </Badge>
            )
          )}
        </div>
      </CardHeader>

      <CardContent className="space-y-4">
        {isCoachLoading ? (
          <CoachSkeleton />
        ) : displayedAdvice ? (
          <>
            {coachError && !isRedFlag && (
              <div className="flex items-start justify-between gap-2 rounded-xl border border-amber-200 bg-amber-50/90 px-3.5 py-2.5 text-xs text-amber-900">
                <div className="flex items-start gap-2">
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
                  <span>{coachError}</span>
                </div>
                <button
                  type="button"
                  onClick={handleRequestAdvice}
                  className="shrink-0 font-semibold text-teal-700 hover:underline"
                >
                  Coba Lagi
                </button>
              </div>
            )}

            <div className="space-y-3">
              <div
                className={cn(
                  'rounded-xl border bg-white p-3.5 shadow-sm',
                  isRedFlag ? 'border-rose-200' : 'border-teal-200/70',
                )}
              >
                <p
                  className={cn(
                    'flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide',
                    isRedFlag ? 'text-rose-700' : 'text-teal-700',
                  )}
                >
                  <Stethoscope className="h-3.5 w-3.5" />
                  Evaluasi Sesi
                </p>
                <p className="mt-1.5 text-sm leading-relaxed text-slate-700">
                  {displayedAdvice.evaluation}
                </p>
              </div>

              <div
                className={cn(
                  'rounded-xl border bg-white p-3.5 shadow-sm',
                  isRedFlag ? 'border-rose-200' : 'border-teal-200/70',
                )}
              >
                <p
                  className={cn(
                    'flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide',
                    isRedFlag ? 'text-rose-700' : 'text-teal-700',
                  )}
                >
                  <MonitorCheck className="h-3.5 w-3.5" />
                  Perbaikan Setup Meja
                </p>
                <p className="mt-1.5 text-sm leading-relaxed text-slate-700">
                  {displayedAdvice.desk_fix}
                </p>
              </div>

              <div
                className={cn(
                  'rounded-xl border p-3.5 shadow-sm',
                  isRedFlag ? 'border-rose-300 bg-rose-50' : 'border-teal-200/70 bg-white',
                )}
              >
                <p
                  className={cn(
                    'flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide',
                    isRedFlag ? 'text-rose-700' : 'text-teal-700',
                  )}
                >
                  {isRedFlag ? <Lock className="h-3.5 w-3.5" /> : <Dumbbell className="h-3.5 w-3.5" />}
                  Rekomendasi Latihan
                </p>
                <p
                  className={cn(
                    'mt-1.5 text-sm leading-relaxed',
                    isRedFlag ? 'font-semibold text-rose-800' : 'text-slate-600',
                  )}
                >
                  {isRedFlag ? RED_FLAG_LOCKED_EXERCISE : displayedAdvice.recommended_exercise}
                </p>
              </div>
            </div>

            {displayedContext && (
              <div
                className={cn(
                  'flex flex-wrap items-center justify-between gap-2 border-t pt-3',
                  isRedFlag ? 'border-rose-200/80' : 'border-teal-200/60',
                )}
              >
                <p className="text-[11px] tabular-nums text-slate-500">
                  Konteks: duduk {displayedContext.sitting_hours}j • postur{' '}
                  {displayedContext.good_posture_pct ?? 100}% • bungkuk{' '}
                  {displayedContext.slouch_count ?? 0}x • nyeri {displayedContext.pain_scale ?? 0}/10
                </p>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="bg-white"
                  onClick={handleRefreshWithLatest}
                >
                  <RefreshCw className="h-3.5 w-3.5" />
                  Perbarui Saran
                </Button>
              </div>
            )}
          </>
        ) : (
          <div className="space-y-3 rounded-xl border border-dashed border-teal-300/80 bg-white/80 p-4 text-center">
            <p className="text-xs leading-relaxed text-slate-600">
              Saran personal akan muncul otomatis setelah Anda menyelesaikan{' '}
              <strong>Skrining LBP</strong> atau <strong>Sesi Fokus / Active Break</strong>. Anda
              juga bisa meminta evaluasi instan sekarang.
            </p>
            <Button type="button" size="sm" onClick={handleRefreshWithLatest}>
              <Sparkles className="h-4 w-4" />
              Minta Saran AI Coach
            </Button>
          </div>
        )}
      </CardContent>
    </Card>
  );
}

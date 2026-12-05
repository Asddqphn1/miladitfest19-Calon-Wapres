import {
  AlertCircle,
  Dumbbell,
  MonitorCheck,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Stethoscope,
} from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { useAppStore } from '@/stores/useAppStore';
import type { CoachRequest } from '@/types';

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

  const handleRequestAdvice = () => {
    const payload = lastCoachRequest ?? defaultRequest;
    void requestCoachAdvice(payload);
  };

  const handleRefreshWithLatest = () => {
    void requestCoachAdvice(defaultRequest);
  };

  return (
    <Card className="border-teal-200 bg-teal-50/50">
      <CardHeader className="pb-4">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <Sparkles className="h-5 w-5 text-teal-600" />
              <CardTitle>AI Ergonomic Coach</CardTitle>
            </div>
            <CardDescription>
              Evaluasi postur dan rekomendasi perbaikan meja personal dari sesi Anda.
            </CardDescription>
          </div>

          {coachAdvice && !isCoachLoading && (
            <Badge variant={coachAdvice.source === 'ai' ? 'default' : 'neutral'}>
              {coachAdvice.source === 'ai' ? (
                <>
                  <Sparkles className="h-3 w-3" />
                  Gemini 2.5 Flash
                </>
              ) : (
                <>
                  <ShieldCheck className="h-3 w-3" />
                  {coachOfflineFallbackUsed ? 'Fallback Lokal' : 'Rule-Based Fallback'}
                </>
              )}
            </Badge>
          )}
        </div>
      </CardHeader>

      <CardContent className="space-y-4">
        {isCoachLoading ? (
          <CoachSkeleton />
        ) : coachAdvice ? (
          <>
            {coachError && (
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
              <div className="rounded-xl border border-teal-200/70 bg-white p-3.5 shadow-sm">
                <p className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-teal-700">
                  <Stethoscope className="h-3.5 w-3.5" />
                  Evaluasi Sesi
                </p>
                <p className="mt-1.5 text-sm leading-relaxed text-slate-600">
                  {coachAdvice.evaluation}
                </p>
              </div>

              <div className="rounded-xl border border-teal-200/70 bg-white p-3.5 shadow-sm">
                <p className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-teal-700">
                  <MonitorCheck className="h-3.5 w-3.5" />
                  Perbaikan Setup Meja
                </p>
                <p className="mt-1.5 text-sm leading-relaxed text-slate-600">
                  {coachAdvice.desk_fix}
                </p>
              </div>

              <div className="rounded-xl border border-teal-200/70 bg-white p-3.5 shadow-sm">
                <p className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-teal-700">
                  <Dumbbell className="h-3.5 w-3.5" />
                  Rekomendasi Latihan
                </p>
                <p className="mt-1.5 text-sm leading-relaxed text-slate-600">
                  {coachAdvice.recommended_exercise}
                </p>
              </div>
            </div>

            {lastCoachRequest && (
              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-teal-200/60 pt-3">
                <p className="text-[11px] tabular-nums text-slate-500">
                  Konteks: duduk {lastCoachRequest.sitting_hours}j • postur{' '}
                  {lastCoachRequest.good_posture_pct}% • bungkuk {lastCoachRequest.slouch_count}x •
                  nyeri {lastCoachRequest.pain_scale}/10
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

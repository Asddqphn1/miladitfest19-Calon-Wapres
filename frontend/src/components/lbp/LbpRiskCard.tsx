import { ArrowUpRight, CheckCircle2, Lock, ShieldAlert, Sparkles } from 'lucide-react';
import { Link } from 'react-router-dom';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { cn } from '@/lib/utils';
import type { LbpAssessment, LbpRiskLevel } from '@/types';
import {
  RISK_BADGE_VARIANT,
  RISK_COPY,
  WHO_WEEKLY_MET_TARGET,
  isLbpRedFlag,
  resolveRecommendedExercises,
} from '@/utils/lbpValidation';

function formatSavedAt(iso: string): string {
  const date = new Date(iso);
  return Number.isNaN(date.getTime())
    ? '—'
    : date.toLocaleString('id-ID', { dateStyle: 'medium', timeStyle: 'short' });
}

export function LbpRiskCard({ assessment }: { assessment: LbpAssessment }) {
  const isRedFlag = isLbpRedFlag(assessment);
  const risk: LbpRiskLevel = isRedFlag ? 'Tinggi' : assessment.risk_level;
  const copy = RISK_COPY[risk];
  const meetsTarget = assessment.ipaq_met >= WHO_WEEKLY_MET_TARGET;
  const metProgress = Math.min(
    100,
    Math.round((assessment.ipaq_met / WHO_WEEKLY_MET_TARGET) * 100),
  );
  const metGap = Math.max(0, Math.round(WHO_WEEKLY_MET_TARGET - assessment.ipaq_met));
  const exercises = resolveRecommendedExercises(risk, assessment.recommended_exercises, isRedFlag);

  return (
    <Card className={cn(isRedFlag && 'border-rose-300 bg-rose-50/20')}>
      <CardHeader className="pb-4">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div className="space-y-1">
            <CardTitle>Hasil Kalkulator Risiko LBP</CardTitle>
            <CardDescription>Dihitung server FastAPI dan tersimpan ke Supabase.</CardDescription>
          </div>
          {isRedFlag ? (
            <Badge
              variant="danger"
              className="border-rose-700 bg-rose-600 font-semibold text-white shadow-sm"
            >
              <ShieldAlert className="h-3.5 w-3.5" />
              Red-Flag Safety Gate Aktif
            </Badge>
          ) : (
            <Badge variant={RISK_BADGE_VARIANT[risk]}>{risk}</Badge>
          )}
        </div>
      </CardHeader>

      <CardContent className="space-y-5">
        <div
          className={cn(
            'rounded-2xl border p-4',
            isRedFlag && 'border-rose-300 bg-rose-50',
            !isRedFlag && risk === 'Rendah' && 'border-emerald-200 bg-emerald-50/60',
            !isRedFlag && risk === 'Sedang' && 'border-amber-200 bg-amber-50/60',
            !isRedFlag && risk === 'Tinggi' && 'border-rose-200 bg-rose-50/60',
          )}
        >
          <p
            className={cn(
              'text-base font-semibold',
              isRedFlag && 'text-rose-800',
              !isRedFlag && risk === 'Rendah' && 'text-emerald-700',
              !isRedFlag && risk === 'Sedang' && 'text-amber-700',
              !isRedFlag && risk === 'Tinggi' && 'text-rose-700',
            )}
          >
            {isRedFlag ? 'Peringatan Keamanan Medis (Risiko Tinggi)' : copy.title}
          </p>
          <p className={cn('mt-1 text-sm leading-relaxed', isRedFlag ? 'text-rose-900' : 'text-slate-600')}>
            {isRedFlag
              ? 'Nyeri berat (≥7/10) atau gejala saraf terdeteksi. Rekomendasi latihan fisik otomatis dikunci demi keselamatan Anda. Hentikan peregangan mandiri dan segera konsultasikan ke dokter atau fisioterapis.'
              : copy.description}
          </p>
        </div>

        <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          {[
            { label: 'Duduk / hari', value: `${assessment.sitting_hours.toLocaleString('id-ID')} jam` },
            { label: 'Skor REBA', value: `${assessment.reba_score} / 15` },
            { label: 'Skala nyeri', value: `${assessment.pain_scale} / 10` },
            { label: 'MET / minggu', value: assessment.ipaq_met.toLocaleString('id-ID') },
          ].map((metric) => (
            <div key={metric.label} className="rounded-xl border border-slate-200/80 bg-slate-50/70 p-3">
              <dt className="text-xs font-medium text-slate-500">{metric.label}</dt>
              <dd className="mt-1 text-sm font-semibold tabular-nums text-slate-900">
                {metric.value}
              </dd>
            </div>
          ))}
        </dl>

        <div className="space-y-2">
          <div className="flex items-center justify-between gap-3 text-xs">
            <span className="font-medium text-slate-600">
              Aktivitas vs target WHO (≥600 MET-menit/minggu)
            </span>
            <span className={cn('shrink-0 font-semibold', meetsTarget ? 'text-emerald-600' : 'text-amber-600')}>
              {meetsTarget
                ? 'Memenuhi target'
                : `Kurang ${metGap.toLocaleString('id-ID')} MET-menit`}
            </span>
          </div>
          <div className="h-2 w-full overflow-hidden rounded-full bg-slate-100">
            <div
              className={cn('h-full rounded-full', meetsTarget ? 'bg-emerald-500' : 'bg-amber-500')}
              style={{ width: `${metProgress}%` }}
            />
          </div>
          <p className="text-xs tabular-nums text-slate-500">
            {assessment.ipaq_met.toLocaleString('id-ID')} / {WHO_WEEKLY_MET_TARGET} MET-menit/minggu
          </p>
        </div>

        {isRedFlag ? (
          <div
            role="alert"
            className="flex items-start gap-3 rounded-2xl border border-rose-300 bg-rose-50 p-4 text-rose-900"
          >
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-rose-600 text-white">
              <Lock className="h-4 w-4" />
            </span>
            <div className="space-y-1">
              <p className="text-sm font-semibold text-rose-900">
                Rekomendasi Latihan Fisik Dinonaktifkan
              </p>
              <p className="text-xs leading-relaxed text-rose-800">
                Demi keamanan medis preventif, program micro-exercise dikunci dan tidak dapat
                direkomendasikan saat gejala bahaya saraf atau nyeri berat (≥7/10) terdeteksi.
                Segera periksakan diri ke dokter atau fisioterapis.
              </p>
            </div>
          </div>
        ) : (
          <div className="space-y-2">
            <p className="flex items-center gap-1.5 text-xs font-medium text-slate-600">
              <Sparkles className="h-3.5 w-3.5 text-teal-600" />
              2 rekomendasi latihan untuk Anda
            </p>
            <div className="grid gap-2 sm:grid-cols-2">
              {exercises.map((exercise) => (
                <Button
                  key={exercise.id}
                  asChild
                  variant="secondary"
                  size="sm"
                  className="h-auto justify-between py-2.5"
                >
                  <Link to="/micro-exercise">
                    <span className="text-left">
                      <span className="block text-sm font-medium text-teal-800">{exercise.name}</span>
                      <span className="block text-xs tabular-nums text-teal-700/80">
                        {exercise.durationMin} mnt • {exercise.met.toFixed(1)} MET
                      </span>
                    </span>
                    <ArrowUpRight className="h-4 w-4 shrink-0" />
                  </Link>
                </Button>
              ))}
            </div>
          </div>
        )}

        <p className="flex items-center gap-1.5 text-xs text-slate-500">
          <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
          <span className="tabular-nums">Tersimpan {formatSavedAt(assessment.created_at)}</span>
        </p>
      </CardContent>
    </Card>
  );
}

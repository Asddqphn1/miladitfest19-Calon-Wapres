import { useState } from 'react';
import { CheckCircle2, Flame, ShieldCheck, Target } from 'lucide-react';
import { Link } from 'react-router-dom';
import { ExercisePlayerModal } from '@/components/ExercisePlayerModal';
import { MicroExerciseCard } from '@/components/MicroExerciseCard';
import { TopNavbar } from '@/components/layout/TopNavbar';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Progress } from '@/components/ui/progress';
import { useAppStore } from '@/stores/useAppStore';
import { useExerciseStore } from '@/stores/useExerciseStore';
import { useLbpStore } from '@/stores/useLbpStore';
import type { WeeklyProgress } from '@/types';
import { resolveOwnAssessment, WHO_WEEKLY_MET_TARGET } from '@/utils/lbpValidation';
import {
  MICRO_EXERCISES,
  defaultWeeklyProgress,
  formatMetValue,
  type MicroExercise,
} from '@/utils/microExercise';

function formatSavedAt(iso: string): string {
  const date = new Date(iso);
  return Number.isNaN(date.getTime())
    ? '—'
    : date.toLocaleString('id-ID', { dateStyle: 'medium', timeStyle: 'short' });
}

export function MicroExercisePage() {
  const user = useAppStore((state) => state.user);
  const lastLog = useExerciseStore((state) => state.lastLog);
  const latestAssessment = useLbpStore((state) => state.latestAssessment);
  const [selectedExercise, setSelectedExercise] = useState<MicroExercise | null>(null);

  const assessment = resolveOwnAssessment(latestAssessment, user?.id);
  // Cache hanya milik pengguna yang sama (pola resolveOwnAssessment untuk perangkat bersama).
  const ownedLog = lastLog && lastLog.user_id === user?.id ? lastLog : null;

  const weekly: WeeklyProgress = ownedLog
    ? ownedLog.weekly
    : assessment
      ? {
          weekly_met: assessment.ipaq_met,
          weekly_met_target: WHO_WEEKLY_MET_TARGET,
          meets_target: assessment.ipaq_met >= WHO_WEEKLY_MET_TARGET,
          progress_pct: Math.min(
            100,
            Math.round((assessment.ipaq_met / WHO_WEEKLY_MET_TARGET) * 100),
          ),
        }
      : defaultWeeklyProgress();

  const weeklyLabel = ownedLog
    ? 'Total latihan Micro-Exercise 7 hari terakhir'
    : assessment
      ? 'Baseline skrining GPAQ/IPAQ (belum ada log latihan)'
      : 'Belum ada data aktivitas mingguan';
  const weeklyRemaining = Math.max(0, Math.round(weekly.weekly_met_target - weekly.weekly_met));

  return (
    <div className="min-h-screen bg-slate-50">
      <TopNavbar />

      <main className="mx-auto max-w-6xl space-y-6 px-4 py-8 sm:px-6">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h1 className="text-2xl font-semibold text-slate-900">
              Micro-Exercise &amp; MET Tracker
            </h1>
            <p className="mt-1 text-sm leading-relaxed text-slate-600">
              Katalog 4 latihan tanpa alat dengan timer interaktif. Setiap latihan yang selesai
              otomatis dikonversi ke MET-menit mingguan.
            </p>
          </div>
          <Badge>
            <ShieldCheck className="h-3.5 w-3.5" />
            Fitur 6 • Katalog &amp; GPAQ/IPAQ MET Tracker
          </Badge>
        </div>

        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          {/* Katalog 4 latihan */}
          <div className="space-y-4 lg:col-span-7">
            <div className="flex items-center justify-between gap-3">
              <div>
                <h2 className="text-lg font-semibold text-slate-900">Katalog Latihan Tanpa Alat</h2>
                <p className="text-xs text-slate-500">
                  5-15 menit per sesi, bisa dilakukan di meja kerja maupun kamar.
                </p>
              </div>
              <Badge variant="neutral">
                <span className="tabular-nums">4 program</span>
              </Badge>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              {MICRO_EXERCISES.map((exercise) => (
                <MicroExerciseCard
                  key={exercise.id}
                  exercise={exercise}
                  onStart={setSelectedExercise}
                />
              ))}
            </div>
          </div>

          {/* Tracker MET mingguan */}
          <div className="lg:col-span-5">
            <Card>
              <CardHeader className="pb-4">
                <div className="flex items-start justify-between gap-2">
                  <div className="space-y-1">
                    <div className="flex items-center gap-2">
                      <Target className="h-5 w-5 text-teal-600" />
                      <CardTitle>Progres MET Mingguan</CardTitle>
                    </div>
                    <CardDescription>
                      Perbandingan aktivitas vs target WHO (≥600 MET-menit/minggu).
                    </CardDescription>
                  </div>
                  {ownedLog && (
                    <Badge variant={ownedLog.streak.daily_streak > 0 ? 'success' : 'neutral'}>
                      <Flame className="h-3.5 w-3.5" />
                      <span className="tabular-nums">{ownedLog.streak.daily_streak} Hari</span>
                    </Badge>
                  )}
                </div>
              </CardHeader>

              <CardContent className="space-y-5">
                <div>
                  <p className="text-3xl font-bold tabular-nums text-slate-900">
                    {formatMetValue(weekly.weekly_met)}
                    <span className="text-base font-medium text-slate-500">
                      {' '}
                      / {weekly.weekly_met_target} MET-menit
                    </span>
                  </p>
                  <p className="mt-1 text-xs text-slate-500">{weeklyLabel}</p>
                </div>

                <Progress
                  value={weekly.progress_pct}
                  indicatorClassName={weekly.meets_target ? 'bg-emerald-500' : undefined}
                />

                <p className="flex items-center gap-1.5 text-xs text-slate-600">
                  {weekly.meets_target ? (
                    <>
                      <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-600" />
                      <span className="font-medium text-emerald-700">
                        Target WHO tercapai. Pertahankan!
                      </span>
                    </>
                  ) : (
                    <span className="tabular-nums">
                      Kurang {formatMetValue(weeklyRemaining)} MET-menit lagi menuju target
                      mingguan.
                    </span>
                  )}
                </p>

                {ownedLog ? (
                  <dl className="space-y-2 rounded-xl border border-teal-100 bg-teal-50/50 p-4 text-sm">
                    <div className="flex items-center justify-between gap-3">
                      <dt className="text-slate-600">Latihan terakhir</dt>
                      <dd className="font-semibold text-slate-900">{ownedLog.exercise_name}</dd>
                    </div>
                    <div className="flex items-center justify-between gap-3">
                      <dt className="text-slate-600">Durasi &amp; intensitas</dt>
                      <dd className="font-semibold tabular-nums text-slate-900">
                        {ownedLog.duration_min} mnt • {ownedLog.met_value.toFixed(1)} MET
                      </dd>
                    </div>
                    <div className="flex items-center justify-between gap-3">
                      <dt className="text-slate-600">MET-menit didapat</dt>
                      <dd className="font-semibold tabular-nums text-teal-700">
                        +{formatMetValue(ownedLog.met_minutes)}
                      </dd>
                    </div>
                    <div className="flex items-center justify-between gap-3">
                      <dt className="text-slate-600">Waktu</dt>
                      <dd className="text-xs tabular-nums text-slate-500">
                        {formatSavedAt(ownedLog.created_at)}
                      </dd>
                    </div>
                  </dl>
                ) : (
                  <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50/60 p-4 text-xs leading-relaxed text-slate-500">
                    Belum ada latihan yang tercatat pada sesi ini. Pilih salah satu latihan di
                    katalog, tuntaskan timernya, dan progres MET mingguan akan terisi otomatis.
                  </div>
                )}

                {assessment ? (
                  <p className="text-xs text-slate-500">
                    Baseline skrining GPAQ/IPAQ:{' '}
                    <span className="font-semibold tabular-nums text-slate-700">
                      {formatMetValue(assessment.ipaq_met)} MET-menit/minggu
                    </span>
                  </p>
                ) : (
                  <p className="text-xs text-slate-500">
                    Skrining belum dilakukan:{' '}
                    <Link
                      to="/screening-lbp"
                      className="font-medium text-teal-600 hover:text-teal-700"
                    >
                      isi skrining LBP
                    </Link>{' '}
                    untuk mendapatkan baseline GPAQ/IPAQ.
                  </p>
                )}
              </CardContent>
            </Card>
          </div>
        </div>
      </main>

      {selectedExercise ? (
        <ExercisePlayerModal
          key={selectedExercise.id}
          exercise={selectedExercise}
          onClose={() => setSelectedExercise(null)}
        />
      ) : null}
    </div>
  );
}

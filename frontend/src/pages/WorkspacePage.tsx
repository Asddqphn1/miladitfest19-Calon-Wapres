import { useEffect } from 'react';
import {
  ClipboardList,
  Flame,
  ShieldCheck,
  TimerReset,
} from 'lucide-react';
import { Link } from 'react-router-dom';
import { ActiveBreakModal } from '@/components/ActiveBreakModal';
import { AdaptiveTimer } from '@/components/AdaptiveTimer';
import { AiCoachCard } from '@/components/AiCoachCard';
import { PostureCam } from '@/components/PostureCam';
import { TopNavbar } from '@/components/layout/TopNavbar';
import { LbpProfileSummary } from '@/components/lbp/LbpProfileSummary';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { useAppStore } from '@/stores/useAppStore';
import { useLbpStore } from '@/stores/useLbpStore';
import { resolveOwnAssessment } from '@/utils/lbpValidation';

export function WorkspacePage() {
  const user = useAppStore((state) => state.user);
  const dailyStreak = useAppStore((state) => state.dailyStreak);
  const dailySittingMinutes = useAppStore((state) => state.dailySittingMinutes);
  const goodPosturePct = useAppStore((state) => state.good_posture_pct);
  const slouchCount = useAppStore((state) => state.slouch_count);
  const lastFocusSession = useAppStore((state) => state.lastFocusSession);
  const timerStatus = useAppStore((state) => state.timerState.status);
  const postureStatus = useAppStore((state) => state.postureStatus);

  useEffect(() => {
    const defaultTitle = 'ErgoPulse — Smart Ergonomic Study & Work Companion';
    if (timerStatus === 'BREAK_ACTIVE') {
      document.title = '🔔 WAKTUNYA BREAK! — ErgoPulse';
    } else if (postureStatus === 'SLOUCHING') {
      document.title = '⚠️ TEGAKKAN POSTUR! — ErgoPulse';
    } else {
      document.title = defaultTitle;
    }

    return () => {
      document.title = defaultTitle;
    };
  }, [postureStatus, timerStatus]);

  const latestAssessment = useLbpStore((state) => state.latestAssessment);
  const assessment = resolveOwnAssessment(latestAssessment, user?.id);

  const defaultCoachRequest = {
    sitting_hours:
      assessment?.sitting_hours ??
      Number(Math.min(24, dailySittingMinutes / 60).toFixed(1)),
    good_posture_pct: lastFocusSession?.good_posture_pct ?? goodPosturePct,
    slouch_count: lastFocusSession?.slouch_count ?? slouchCount,
    pain_scale: assessment?.pain_scale ?? 0,
    weekly_met: assessment?.ipaq_met ?? 0,
    has_red_flag_symptoms: Boolean(assessment?.has_red_flag_symptoms || assessment?.is_red_flag),
  };

  return (
    <div className="min-h-screen bg-canvas">
      <TopNavbar />

      <main className="mx-auto max-w-6xl space-y-6 px-4 py-8 sm:px-6">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h1 className="text-2xl font-semibold text-slate-900">
              Live Workspace — Posture &amp; Focus Timer
            </h1>
            <p className="mt-1 text-sm leading-relaxed text-slate-600">
              Pantau postur duduk 100% di browser dan kelola ritme fokus serta Active Break Anda.
            </p>
          </div>
          <Badge>
            <ShieldCheck className="h-3.5 w-3.5" />
            Fitur 3–5 • Posture, Timer &amp; AI Coach
          </Badge>
        </div>

        {assessment ? null : (
          <div className="flex flex-col gap-3 rounded-2xl border border-teal-200 bg-teal-50/60 px-4 py-3.5 shadow-sm sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-start gap-2.5">
              <ClipboardList className="mt-0.5 h-5 w-5 shrink-0 text-teal-600" />
              <div>
                <p className="text-sm font-medium text-slate-900">
                  Skrining baseline LBP belum dilakukan
                </p>
                <p className="text-xs text-slate-600">
                  Isi 4 parameter skrining (sekitar 2 menit) agar badge risiko LBP dan rekomendasi
                  latihan tampil di ringkasan profil Anda.
                </p>
              </div>
            </div>
            <Button asChild size="sm" className="shrink-0">
              <Link to="/screening-lbp">Mulai Skrining</Link>
            </Button>
          </div>
        )}

        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          <div className="space-y-6 lg:col-span-7">
            <AdaptiveTimer />
            <PostureCam />
          </div>

          <div className="space-y-6 lg:col-span-5">
            {/* Kartu Daily Streak & Ringkasan Sesi Fokus Terakhir */}
            <Card>
              <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-4">
                <div className="space-y-1">
                  <div className="flex items-center gap-2">
                    <TimerReset className="h-5 w-5 text-teal-600" />
                    <CardTitle>Daily Streak &amp; Sesi Fokus</CardTitle>
                  </div>
                  <CardDescription>
                    Tuntaskan Active Break untuk menjaga streak harian Anda.
                  </CardDescription>
                </div>
                <Badge variant={dailyStreak > 0 ? 'success' : 'neutral'}>
                  <Flame className="h-3.5 w-3.5" />
                  <span className="tabular-nums">{dailyStreak} Hari</span>
                </Badge>
              </CardHeader>

              <CardContent>
                {lastFocusSession ? (
                  <dl className="space-y-2 rounded-xl border border-emerald-200/70 bg-emerald-50/40 p-4 text-sm">
                    <div className="flex items-center justify-between gap-3">
                      <dt className="text-slate-600">Sesi terakhir</dt>
                      <dd className="font-semibold tabular-nums text-slate-900">
                        {lastFocusSession.duration_min} menit fokus
                      </dd>
                    </div>
                    <div className="flex items-center justify-between gap-3">
                      <dt className="text-slate-600">Postur ergonomis</dt>
                      <dd className="font-semibold tabular-nums text-emerald-700">
                        {lastFocusSession.good_posture_pct.toFixed(1)}% ({lastFocusSession.slouch_count}x bungkuk)
                      </dd>
                    </div>
                    <div className="flex items-center justify-between gap-3">
                      <dt className="text-slate-600">Status Active Break</dt>
                      <dd className="font-medium text-slate-900">
                        {lastFocusSession.break_completed
                          ? `Selesai (+${lastFocusSession.stretch_minutes} mnt peregangan)`
                          : 'Dilewati'}
                      </dd>
                    </div>
                  </dl>
                ) : (
                  <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50/60 p-4 text-xs leading-relaxed text-slate-500">
                    Belum ada sesi fokus yang tersimpan pada sesi ini. Mulai timer fokus dan
                    tuntaskan Active Break untuk mencatat progres pertama Anda.
                  </div>
                )}
              </CardContent>
            </Card>

            <AiCoachCard defaultRequest={defaultCoachRequest} />

            <LbpProfileSummary assessment={assessment} />
          </div>
        </div>
      </main>

      <ActiveBreakModal />
    </div>
  );
}

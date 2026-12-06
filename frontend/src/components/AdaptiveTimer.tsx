import { useEffect, useState } from 'react';
import { Bell, BellOff, BellRing, Clock, Pause, Play, RotateCcw, Sparkles } from 'lucide-react';
import { toast } from 'sonner';
import breakReminderSvgUrl from '@/assets/break-reminder-interactive-fix.svg?url';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Progress } from '@/components/ui/progress';
import { playBreakBellChime, unlockAudio } from '@/lib/audioAlert';
import { createBackgroundTicker } from '@/lib/backgroundTicker';
import {
  dismissFocusBreakNotification,
  getDesktopNotificationPermission,
  notifyFocusBreakReady,
  requestDesktopNotificationPermission,
  sendTestDesktopNotification,
  subscribeNotificationPermission,
  type DesktopNotificationPermission,
} from '@/lib/browserNotification';
import { cn } from '@/lib/utils';
import { useAppStore } from '@/stores/useAppStore';
import {
  DAILY_SITTING_SAFE_LIMIT_MIN,
  DAILY_SITTING_WARN_MIN,
  formatCountdown,
  formatHoursMinutes,
} from '@/utils/focusTimer';

const RING_RADIUS = 56;
const RING_CIRCUMFERENCE = 2 * Math.PI * RING_RADIUS;

export function AdaptiveTimer() {
  const demoMode = useAppStore((state) => state.demoMode);
  const timerState = useAppStore((state) => state.timerState);
  const dailySittingMinutes = useAppStore((state) => state.dailySittingMinutes);
  const isAudioMuted = useAppStore((state) => state.isAudioMuted);

  const startTimer = useAppStore((state) => state.startTimer);
  const pauseTimer = useAppStore((state) => state.pauseTimer);
  const resetTimer = useAppStore((state) => state.resetTimer);
  const triggerActiveBreak = useAppStore((state) => state.triggerActiveBreak);

  const [remainingMs, setRemainingMs] = useState(() => timerState.targetDurationMs);
  const [notifPermission, setNotifPermission] = useState<DesktopNotificationPermission>(() =>
    getDesktopNotificationPermission(),
  );

  useEffect(() => {
    const syncPermission = () => {
      setNotifPermission(getDesktopNotificationPermission());
    };
    const unsubscribe = subscribeNotificationPermission(setNotifPermission);
    document.addEventListener('visibilitychange', syncPermission);
    return () => {
      unsubscribe();
      document.removeEventListener('visibilitychange', syncPermission);
    };
  }, []);

  useEffect(() => {
    if (timerState.status !== 'BREAK_ACTIVE') {
      dismissFocusBreakNotification();
    }
  }, [timerState.status]);

  useEffect(() => {
    const syncRemaining = () => {
      const current = useAppStore.getState().timerState;
      if (current.status === 'BREAK_ACTIVE') {
        setRemainingMs(0);
        return;
      }

      const activeDelta =
        current.status === 'RUNNING' && current.startedAtMs !== null
          ? Math.max(0, Date.now() - current.startedAtMs)
          : 0;
      const totalElapsed = current.accumulatedElapsedMs + activeDelta;
      const nextRemaining = Math.max(0, current.targetDurationMs - totalElapsed);
      setRemainingMs(nextRemaining);

      if (current.status === 'RUNNING' && nextRemaining === 0) {
        triggerActiveBreak();
        playBreakBellChime(useAppStore.getState().isAudioMuted);
        notifyFocusBreakReady();
        toast.custom(
          () => (
            <div className="flex w-full max-w-sm items-center gap-3 rounded-2xl border border-line bg-canvas p-3 shadow-lg">
              <img
                src={breakReminderSvgUrl}
                alt="Waktunya Breaktime"
                className="h-14 w-16 shrink-0 rounded-xl border border-line bg-mint-tint object-contain p-1"
              />
              <div className="min-w-0">
                <p className="text-sm font-bold text-ink">Waktunya Breaktime!</p>
                <p className="mt-0.5 text-xs leading-snug text-ink-secondary">
                  Jauhkan mata dari layar &amp; mulai peregangan singkat Anda.
                </p>
              </div>
            </div>
          ),
          { duration: 6000 },
        );
      }
    };

    syncRemaining();

    if (timerState.status !== 'RUNNING') {
      return;
    }

    const stopTicker = createBackgroundTicker(syncRemaining, 250);
    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        syncRemaining();
      }
    };
    document.addEventListener('visibilitychange', handleVisibility);

    return () => {
      stopTicker();
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, [
    timerState.accumulatedElapsedMs,
    timerState.startedAtMs,
    timerState.status,
    timerState.targetDurationMs,
    triggerActiveBreak,
  ]);

  const elapsedPct =
    timerState.targetDurationMs > 0
      ? Math.min(
          100,
          Math.max(
            0,
            ((timerState.targetDurationMs - remainingMs) / timerState.targetDurationMs) * 100,
          ),
        )
      : 0;

  const strokeDashoffset = RING_CIRCUMFERENCE * (1 - elapsedPct / 100);

  // Akumulasi duduk harian ditambah menit aktif yang sedang berjalan pada sesi ini
  const runningActiveMs =
    timerState.status === 'RUNNING' && timerState.startedAtMs !== null
      ? Math.max(0, Date.now() - timerState.startedAtMs)
      : 0;
  const liveSessionMinutes = Math.floor(
    (timerState.sessionFocusElapsedMs + timerState.accumulatedElapsedMs + runningActiveMs) / 60_000,
  );
  const totalSittingMin = dailySittingMinutes + liveSessionMinutes;
  const sittingPct = Math.min(100, (totalSittingMin / DAILY_SITTING_SAFE_LIMIT_MIN) * 100);

  const sittingIndicatorClass =
    totalSittingMin >= DAILY_SITTING_SAFE_LIMIT_MIN
      ? 'bg-rose-600'
      : totalSittingMin > DAILY_SITTING_WARN_MIN
        ? 'bg-amber-500'
        : 'bg-teal-600';

  const statusBadge = (() => {
    switch (timerState.status) {
      case 'RUNNING':
        return { label: 'Sesi Fokus Aktif', variant: 'success' as const };
      case 'PAUSED':
        return { label: 'Dijeda', variant: 'warning' as const };
      case 'BREAK_ACTIVE':
        return { label: 'Active Break Berlangsung', variant: 'default' as const };
      default:
        return { label: 'Siap Mulai', variant: 'neutral' as const };
    }
  })();

  const handleStartOrResume = () => {
    void unlockAudio();
    void requestDesktopNotificationPermission();
    startTimer();
  };

  const handleReset = () => {
    resetTimer();
    toast.info('Timer fokus direset ke durasi awal.');
  };

  const handleManualBreakPreview = () => {
    void unlockAudio();
    void requestDesktopNotificationPermission();
    triggerActiveBreak();
    playBreakBellChime(isAudioMuted);
  };

  const handleEnableOrTestBanner = async () => {
    void unlockAudio();
    const permission = await requestDesktopNotificationPermission();
    setNotifPermission(permission);

    if (permission === 'granted') {
      const sent = sendTestDesktopNotification();
      if (sent) {
        toast.success('Banner Notifikasi Desktop dikirim! Cek pojok kanan bawah layar Anda.');
      } else {
        toast.info('Izin notifikasi aktif, tetapi browser membatasi pratinjau banner saat ini.');
      }
      return;
    }

    if (permission === 'denied') {
      toast.error(
        'Izin notifikasi diblokir browser. Buka ikon pengaturan di sebelah kiri URL lalu ubah Notifications menjadi Allow.',
      );
      return;
    }

    toast.info('Pilih "Allow / Izinkan" pada popup browser agar banner muncul saat pindah tab.');
  };

  return (
    <Card>
      <CardHeader className="flex flex-col gap-2 pb-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <Clock className="h-5 w-5 text-teal-600" />
            <CardTitle>Adaptive Ergonomic Timer</CardTitle>
            <Badge variant={statusBadge.variant}>{statusBadge.label}</Badge>
          </div>
          <CardDescription>
            Timer akurat berbasis <code className="rounded bg-slate-100 px-1 text-xs">Date.now()</code>{' '}
            meski berpindah tab, otomatis memicu Active Break saat mencapai 00:00.
          </CardDescription>
        </div>

        {demoMode && (
          <Badge variant="warning">
            <Sparkles className="h-3.5 w-3.5" />
            Demo Mode: 15 dtk
          </Badge>
        )}
      </CardHeader>

      <CardContent className="space-y-6">
        <div className="flex flex-col items-center justify-between gap-6 rounded-2xl border border-slate-200/80 bg-slate-50/60 p-5 sm:flex-row">
          <div className="relative flex h-36 w-36 shrink-0 items-center justify-center">
            <svg className="h-36 w-36 -rotate-90" viewBox="0 0 132 132" aria-hidden="true">
              <circle
                cx="66"
                cy="66"
                r={RING_RADIUS}
                strokeWidth="8"
                className="fill-none stroke-slate-200"
              />
              <circle
                cx="66"
                cy="66"
                r={RING_RADIUS}
                strokeWidth="8"
                strokeLinecap="round"
                strokeDasharray={RING_CIRCUMFERENCE}
                strokeDashoffset={strokeDashoffset}
                className={cn(
                  'fill-none transition-all duration-200',
                  timerState.status === 'PAUSED' ? 'stroke-amber-500' : 'stroke-teal-600',
                )}
              />
            </svg>
            <div className="absolute inset-0 flex flex-col items-center justify-center">
              <span className="text-3xl font-bold tracking-tight tabular-nums text-slate-900">
                {formatCountdown(remainingMs)}
              </span>
              <span className="mt-0.5 text-[11px] font-medium text-slate-500">
                {timerState.snoozeCount > 0 ? 'Tunda 1/1' : demoMode ? 'Target 15 dtk' : 'Target 5 mnt'}
              </span>
            </div>
          </div>

          <div className="flex flex-1 flex-col items-center space-y-4 text-center sm:items-start sm:text-left">
            <div className="space-y-1">
              <p className="text-xs font-medium uppercase tracking-wider text-slate-500">
                Hitung Mundur Sesi Fokus
              </p>
              <p className="text-5xl font-bold tracking-tight tabular-nums text-slate-900">
                {formatCountdown(remainingMs)}
              </p>
            </div>

            <div className="flex flex-wrap items-center justify-center gap-2 sm:justify-start">
              {timerState.status === 'RUNNING' ? (
                <Button type="button" variant="outline" onClick={pauseTimer}>
                  <Pause className="h-4 w-4" />
                  Jeda
                </Button>
              ) : (
                <Button
                  type="button"
                  disabled={timerState.status === 'BREAK_ACTIVE'}
                  onClick={handleStartOrResume}
                >
                  <Play className="h-4 w-4" />
                  {timerState.status === 'PAUSED' ? 'Lanjutkan' : 'Mulai Fokus'}
                </Button>
              )}

              <Button
                type="button"
                variant="outline"
                disabled={timerState.status === 'IDLE'}
                onClick={handleReset}
              >
                <RotateCcw className="h-4 w-4" />
                Reset
              </Button>

              <Button
                type="button"
                variant="secondary"
                disabled={timerState.status === 'BREAK_ACTIVE'}
                onClick={handleManualBreakPreview}
              >
                <Sparkles className="h-4 w-4" />
                Active Break Sekarang
              </Button>
            </div>
          </div>
        </div>

        {/* Status & Uji Banner Notifikasi Desktop (OS Notification) */}
        <div
          className={cn(
            'flex flex-col gap-3 rounded-xl border px-4 py-3 text-xs sm:flex-row sm:items-center sm:justify-between',
            notifPermission === 'granted'
              ? 'border-[#CFE1DA] bg-mint-tint text-ink'
              : notifPermission === 'denied'
                ? 'border-amber-200 bg-amber-50/80 text-amber-900'
                : 'border-line bg-surface text-ink-secondary',
          )}
        >
          <div className="flex items-start gap-2.5">
            {notifPermission === 'granted' ? (
              <BellRing className="mt-0.5 h-4 w-4 shrink-0 text-sage" />
            ) : notifPermission === 'denied' ? (
              <BellOff className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
            ) : (
              <Bell className="mt-0.5 h-4 w-4 shrink-0 text-sage" />
            )}
            <div className="space-y-0.5">
              <p className="font-semibold text-ink">
                {notifPermission === 'granted'
                  ? 'Banner Notifikasi Desktop (OS) Aktif'
                  : notifPermission === 'denied'
                    ? 'Banner Notifikasi Desktop Diblokir Browser'
                    : notifPermission === 'unsupported'
                      ? 'Browser Tidak Mendukung Notifikasi Desktop'
                      : 'Aktifkan Banner Notifikasi Desktop untuk Tab Lain'}
              </p>
              <p className="leading-relaxed text-ink-secondary">
                {notifPermission === 'granted'
                  ? 'Saat waktu Break tiba atau postur membungkuk di tab lain, banner notifikasi OS akan muncul di layar Anda.'
                  : notifPermission === 'denied'
                    ? 'Klik ikon gembok/pengaturan di kiri address bar browser → set Notifications ke Allow, lalu muat ulang halaman.'
                    : notifPermission === 'unsupported'
                      ? 'Gunakan Chrome, Edge, atau Firefox versi terbaru untuk menampilkan banner notifikasi di luar tab.'
                      : 'Browser memblokir popup di tab lain kecuali izin Notifikasi Desktop diaktifkan.'}
              </p>
            </div>
          </div>

          {notifPermission !== 'unsupported' && notifPermission !== 'denied' && (
            <Button
              type="button"
              size="sm"
              variant={notifPermission === 'granted' ? 'outline' : 'default'}
              className="shrink-0 bg-canvas"
              onClick={() => void handleEnableOrTestBanner()}
            >
              <BellRing className="h-3.5 w-3.5" />
              {notifPermission === 'granted' ? 'Uji Banner' : 'Izinkan Banner'}
            </Button>
          )}
        </div>

        {/* Bar Akumulasi Duduk Harian */}
        <div className="space-y-2 rounded-xl border border-slate-200/80 bg-white p-4">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="font-semibold text-slate-700">Akumulasi Duduk Harian</span>
            <span
              className={cn(
                'font-semibold tabular-nums',
                totalSittingMin >= DAILY_SITTING_SAFE_LIMIT_MIN
                  ? 'text-rose-600'
                  : totalSittingMin > DAILY_SITTING_WARN_MIN
                    ? 'text-amber-600'
                    : 'text-slate-700',
              )}
            >
              {formatHoursMinutes(totalSittingMin)} / 6j 00m batas aman
            </span>
          </div>

          <Progress value={sittingPct} indicatorClassName={sittingIndicatorClass} />

          <p className="text-[11px] leading-relaxed text-slate-500">
            {totalSittingMin >= DAILY_SITTING_SAFE_LIMIT_MIN
              ? 'Batas duduk aman 6 jam/hari tercapai. Disarankan berdiri dan lakukan peregangan menyeluruh.'
              : totalSittingMin > DAILY_SITTING_WARN_MIN
                ? 'Durasi duduk sudah melewati 4 jam hari ini. Jaga ritme Active Break setiap 5 menit.'
                : 'Akumulasi duduk masih dalam batas aman. Lakukan Active Break saat timer selesai untuk menjaga daily streak.'}
          </p>
        </div>
      </CardContent>
    </Card>
  );
}

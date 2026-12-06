import {
  ArrowRight,
  BellRing,
  Clock,
  Eye,
  Flame,
  Loader2,
  MousePointerClick,
  Sparkles,
  StretchHorizontal,
} from 'lucide-react';
import breakReminderSvgUrl from '@/assets/break-reminder-interactive-fix.svg?url';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';

interface BreakAlertHeroProps {
  demoMode: boolean;
  dailyStreak: number;
  sessionMinutes: number;
  goodPosturePct: number;
  slouchCount: number;
  snoozeExhausted: boolean;
  isSubmitting: boolean;
  onStartStretching: () => void;
  onSnooze: () => void;
  onSkipBreak: () => void;
}

export function BreakAlertHero({
  demoMode,
  dailyStreak,
  sessionMinutes,
  goodPosturePct,
  slouchCount,
  snoozeExhausted,
  isSubmitting,
  onStartStretching,
  onSnooze,
  onSkipBreak,
}: BreakAlertHeroProps) {
  return (
    <div className="grid grid-cols-1 items-stretch gap-6 lg:grid-cols-12">
      {/* Kiri: Panggung Ilustrasi Interaktif SVG (<object> menjaga script & animasi SVG tetap aktif) */}
      <div className="flex flex-col justify-between rounded-2xl border border-line bg-gradient-to-br from-mint-tint via-canvas to-highlight-soft/60 p-4 shadow-sm lg:col-span-7">
        <div className="relative overflow-hidden rounded-xl border border-line/80 bg-canvas/80">
          <object
            type="image/svg+xml"
            data={breakReminderSvgUrl}
            aria-label="Ilustrasi interaktif seseorang sedang meregangkan tubuh di meja kerja saat waktu istirahat"
            className="block aspect-[6/5] w-full"
          >
            <img
              src={breakReminderSvgUrl}
              alt="Waktunya Break! Jauhkan mata dari layar dan regangkan badan"
              className="block aspect-[6/5] w-full object-contain"
            />
          </object>
        </div>

        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 px-1 text-xs text-ink-secondary">
          <span className="inline-flex items-center gap-1.5 font-medium text-sage-hover">
            <MousePointerClick className="h-3.5 w-3.5 text-sage" />
            Ilustrasi interaktif: coba klik karakter, gelas kopi, ikon mata, atau tanaman
          </span>
          {demoMode ? (
            <Badge variant="warning">Demo Mode (5 dtk/gerakan)</Badge>
          ) : (
            <Badge variant="default">3 Gerakan • ~3 Menit</Badge>
          )}
        </div>
      </div>

      {/* Kanan: Konten Alert Breaktime & Tombol Aksi */}
      <div className="flex flex-col justify-between space-y-5 lg:col-span-5">
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="inline-flex items-center gap-2 rounded-full border border-highlight/80 bg-highlight-soft px-3 py-1 text-xs font-semibold text-highlight-foreground">
              <span className="relative flex h-2 w-2">
                <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-[#E3745B] opacity-75" />
                <span className="relative inline-flex h-2 w-2 rounded-full bg-[#E3745B]" />
              </span>
              <BellRing className="h-3.5 w-3.5 text-[#B5830F]" />
              Waktunya Breaktime!
            </div>

            <Badge variant={dailyStreak > 0 ? 'success' : 'neutral'}>
              <Flame className="h-3.5 w-3.5" />
              <span className="tabular-nums">{dailyStreak} Hari Streak</span>
            </Badge>
          </div>

          <div className="space-y-1.5">
            <h2 id="active-break-title" className="text-2xl font-bold tracking-tight text-ink">
              Jauhkan Mata dari Layar &amp; Regangkan Badan
            </h2>
            <p className="text-sm leading-relaxed text-ink-secondary">
              Sesi fokus Anda baru saja selesai. Ambil jeda singkat untuk mengendurkan bahu,
              punggung bawah, dan menyegarkan fokus mata.
            </p>
          </div>

          {/* 2 Checklist Pemulihan Cepat */}
          <div className="space-y-2.5">
            <div className="flex items-start gap-3 rounded-xl border border-line bg-surface p-3">
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-mint-soft text-sage-hover">
                <Eye className="h-4 w-4" />
              </span>
              <div>
                <p className="text-xs font-semibold text-ink">Relaksasi Mata (Aturan 20-20-20)</p>
                <p className="mt-0.5 text-xs leading-relaxed text-ink-secondary">
                  Alihkan pandangan ke objek sejauh ±6 meter selama 20 detik sebelum lanjut.
                </p>
              </div>
            </div>

            <div className="flex items-start gap-3 rounded-xl border border-line bg-surface p-3">
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-highlight-soft text-[#875F08]">
                <StretchHorizontal className="h-4 w-4" />
              </span>
              <div>
                <p className="text-xs font-semibold text-ink">
                  Dekompresi Tulang Belakang (3 Gerakan)
                </p>
                <p className="mt-0.5 text-xs leading-relaxed text-ink-secondary">
                  Tuntaskan 3 gerakan peregangan ringan untuk menjaga daily streak tetap aktif.
                </p>
              </div>
            </div>
          </div>

          {/* Ringkasan Metrik Sesi */}
          <dl className="grid grid-cols-3 gap-2">
            <div className="rounded-xl border border-line bg-canvas p-2.5 text-center">
              <dt className="text-[11px] font-medium text-ink-muted">Fokus</dt>
              <dd className="mt-0.5 text-sm font-bold tabular-nums text-ink">
                {sessionMinutes} mnt
              </dd>
            </div>
            <div className="rounded-xl border border-line bg-canvas p-2.5 text-center">
              <dt className="text-[11px] font-medium text-ink-muted">Postur Baik</dt>
              <dd className="mt-0.5 text-sm font-bold tabular-nums text-sage-hover">
                {goodPosturePct.toFixed(0)}%
              </dd>
            </div>
            <div className="rounded-xl border border-line bg-canvas p-2.5 text-center">
              <dt className="text-[11px] font-medium text-ink-muted">Bungkuk</dt>
              <dd className="mt-0.5 text-sm font-bold tabular-nums text-ink">{slouchCount}x</dd>
            </div>
          </dl>
        </div>

        {/* Cluster Tombol Aksi */}
        <div className="space-y-2.5 border-t border-line pt-4">
          <Button
            type="button"
            size="lg"
            className="w-full justify-between px-5 text-sm font-semibold shadow-sm"
            disabled={isSubmitting}
            onClick={onStartStretching}
          >
            <span className="inline-flex items-center gap-2">
              <Sparkles className="h-4 w-4 text-highlight" />
              Mulai 3 Gerakan Peregangan
            </span>
            <ArrowRight className="h-4 w-4" />
          </Button>

          <div className="grid grid-cols-2 gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={snoozeExhausted || isSubmitting}
              onClick={onSnooze}
            >
              <Clock className="h-3.5 w-3.5" />
              {snoozeExhausted ? 'Tunda Terpakai' : demoMode ? 'Tunda (10 dtk)' : 'Tunda 5 Menit'}
            </Button>

            <Button
              type="button"
              variant="ghost"
              size="sm"
              disabled={isSubmitting}
              onClick={onSkipBreak}
            >
              {isSubmitting ? (
                <>
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  Menyimpan...
                </>
              ) : (
                'Lewati Break'
              )}
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}

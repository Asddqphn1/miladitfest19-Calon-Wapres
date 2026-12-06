import { useState } from 'react';
import {
  AlertCircle,
  Check,
  Copy,
  Crown,
  Flame,
  Medal,
  RefreshCw,
  Trophy,
  Users,
} from 'lucide-react';
import { toast } from 'sonner';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { cn } from '@/lib/utils';
import type { LeaderboardEntry, LeaderboardResponse } from '@/types';
import { copyInviteCode } from '@/utils/groupValidation';
import { formatMetValue } from '@/utils/microExercise';

function formatGeneratedAt(iso: string): string {
  const date = new Date(iso);
  return Number.isNaN(date.getTime())
    ? '—'
    : date.toLocaleString('id-ID', { dateStyle: 'medium', timeStyle: 'short' });
}

/** Penanda 3 besar sesuai design.md: mahkota/medali untuk peringkat teratas. */
function RankBadge({ rank }: { rank: number }) {
  if (rank === 1) {
    return (
      <span
        className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-amber-100 text-amber-600"
        aria-label="Peringkat 1"
      >
        <Crown className="h-4 w-4" />
      </span>
    );
  }
  if (rank === 2 || rank === 3) {
    return (
      <span
        className={cn(
          'flex h-8 w-8 shrink-0 items-center justify-center rounded-full',
          rank === 2 ? 'bg-slate-100 text-slate-500' : 'bg-orange-100 text-orange-700',
        )}
        aria-label={`Peringkat ${rank}`}
      >
        <Medal className="h-4 w-4" />
      </span>
    );
  }
  return (
    <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-slate-50 text-xs font-semibold tabular-nums text-slate-500">
      {rank}
    </span>
  );
}

function LeaderboardRow({
  entry,
  isCurrentUser,
}: {
  entry: LeaderboardEntry;
  isCurrentUser: boolean;
}) {
  return (
    <li
      className={cn(
        'flex items-center gap-3 rounded-xl border px-3.5 py-3 transition-colors',
        isCurrentUser
          ? 'border-teal-300 bg-teal-50/70'
          : 'border-slate-200/80 bg-white hover:bg-slate-50/60',
      )}
    >
      <RankBadge rank={entry.rank} />
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-semibold text-slate-900">
          {entry.full_name}
          {isCurrentUser ? (
            <span className="ml-2 rounded-full bg-teal-600 px-2 py-0.5 align-middle text-[10px] font-medium text-white">
              Anda
            </span>
          ) : null}
        </p>
        <p className="mt-0.5 text-xs text-slate-500">
          <span className="font-medium tabular-nums text-slate-700">
            {formatMetValue(entry.weekly_met)}
          </span>{' '}
          MET-menit • peregangan{' '}
          <span className="tabular-nums">{formatMetValue(entry.weekly_stretch_min)}</span> mnt
        </p>
      </div>
      <Badge variant={entry.daily_streak > 0 ? 'success' : 'neutral'}>
        <Flame className="h-3.5 w-3.5" />
        <span className="tabular-nums">{entry.daily_streak} hari</span>
      </Badge>
    </li>
  );
}

function LoadingSkeleton() {
  return (
    <div className="space-y-2.5" aria-hidden="true">
      {[0, 1, 2, 3].map((index) => (
        <div
          key={index}
          className="flex items-center gap-3 rounded-xl border border-slate-200/80 px-3.5 py-3"
        >
          <div className="h-8 w-8 animate-pulse rounded-full bg-slate-100" />
          <div className="flex-1 space-y-1.5">
            <div className="h-3.5 w-1/3 animate-pulse rounded bg-slate-100" />
            <div className="h-3 w-1/2 animate-pulse rounded bg-slate-50" />
          </div>
          <div className="h-6 w-16 animate-pulse rounded-full bg-slate-100" />
        </div>
      ))}
    </div>
  );
}

interface LeaderboardPanelProps {
  leaderboard: LeaderboardResponse | null;
  isLoading: boolean;
  error: string | null;
  /** UUID pengguna login saat ini untuk menyorot baris "Anda". */
  currentUserId: string | null | undefined;
  /** True bila data berasal dari fallback Mode Demo Lokal (bukan server). */
  isLocalFallback: boolean;
  onRetry: () => void;
}

export function LeaderboardPanel({
  leaderboard,
  isLoading,
  error,
  currentUserId,
  isLocalFallback,
  onRetry,
}: LeaderboardPanelProps) {
  const [copied, setCopied] = useState(false);
  const inviteCode = leaderboard?.group.invite_code ?? null;

  const handleCopy = async () => {
    if (!inviteCode) return;
    const copiedOk = await copyInviteCode(inviteCode);
    if (copiedOk) {
      setCopied(true);
      toast.success(`Kode grup ${inviteCode} disalin. Bagikan ke teman Anda!`);
      window.setTimeout(() => setCopied(false), 2000);
    } else {
      toast.error(`Gagal menyalin kode. Salin manual: ${inviteCode}`);
    }
  };

  return (
    <Card>
      <CardHeader className="pb-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex min-w-0 items-center gap-3">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-teal-50 text-teal-600">
              <Trophy className="h-5 w-5" />
            </span>
            <div className="min-w-0">
              <CardTitle className="truncate">
                {leaderboard?.group.name ?? 'Papan Peringkat Mingguan'}
              </CardTitle>
              <CardDescription>
                Kompetisi sehat 7 hari terakhir: MET-menit, menit peregangan, lalu streak.
              </CardDescription>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {inviteCode ? (
              <button
                type="button"
                onClick={() => void handleCopy()}
                title="Salin kode undangan grup"
                className="inline-flex items-center gap-1.5 rounded-full border border-teal-200 bg-teal-50 px-3 py-1.5 text-xs font-semibold tracking-widest text-teal-700 transition-colors hover:bg-teal-100"
              >
                <span className="font-mono">{inviteCode}</span>
                {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
              </button>
            ) : null}
            <Button
              type="button"
              variant="outline"
              size="icon"
              onClick={onRetry}
              disabled={isLoading || !inviteCode}
              aria-label="Muat ulang papan peringkat"
            >
              <RefreshCw className={cn('h-4 w-4', isLoading && 'animate-spin')} />
            </Button>
          </div>
        </div>
      </CardHeader>

      <CardContent className="space-y-4">
        {isLocalFallback ? (
          <div className="flex items-start gap-2 rounded-xl border border-highlight/70 bg-highlight-soft px-3.5 py-2.5 text-xs text-highlight-foreground">
            <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
            <p>
              Mode Demo Lokal: papan peringkat memuat data perangkat ini saja. Jalankan FastAPI +
              Supabase untuk melihat data peer sungguhan.
            </p>
          </div>
        ) : null}

        {isLoading && !leaderboard ? <LoadingSkeleton /> : null}

        {!isLoading && error && !leaderboard ? (
          <div className="flex flex-col items-start gap-3 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3.5 text-xs text-rose-700">
            <div className="flex items-start gap-2">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
              <div>
                <p className="font-semibold">Gagal memuat papan peringkat</p>
                <p className="mt-0.5">{error}</p>
              </div>
            </div>
            <Button type="button" variant="outline" size="sm" onClick={onRetry}>
              <RefreshCw className="h-3.5 w-3.5" />
              Coba Lagi
            </Button>
          </div>
        ) : null}

        {leaderboard && leaderboard.entries.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50/60 px-4 py-8 text-center">
            <Users className="mx-auto h-8 w-8 text-slate-300" />
            <p className="mt-2 text-sm font-semibold text-slate-700">Belum ada anggota tercatat</p>
            <p className="mt-1 text-xs leading-relaxed text-slate-500">
              Bagikan kode undangan {leaderboard.group.invite_code} agar teman bergabung dan
              papan peringkat terisi.
            </p>
          </div>
        ) : null}

        {leaderboard && leaderboard.entries.length > 0 ? (
          <ul className="space-y-2.5">
            {leaderboard.entries.map((entry) => (
              <LeaderboardRow
                key={entry.user_id}
                entry={entry}
                isCurrentUser={entry.user_id === currentUserId}
              />
            ))}
          </ul>
        ) : null}

        {leaderboard ? (
          <p className="text-xs text-slate-500">
            <span className="tabular-nums">{leaderboard.total_members}</span> anggota • diperbarui{' '}
            <span className="tabular-nums">{formatGeneratedAt(leaderboard.generated_at)}</span>
          </p>
        ) : null}
      </CardContent>
    </Card>
  );
}
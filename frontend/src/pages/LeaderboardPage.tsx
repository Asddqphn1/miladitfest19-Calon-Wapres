import { useCallback, useEffect, useState } from 'react';
import { Copy, Info, ShieldCheck, UserPlus, UsersRound } from 'lucide-react';
import { toast } from 'sonner';
import { TopNavbar } from '@/components/layout/TopNavbar';
import { CreateGroupCard } from '@/components/leaderboard/CreateGroupCard';
import { JoinGroupModal } from '@/components/leaderboard/JoinGroupModal';
import { LeaderboardPanel } from '@/components/leaderboard/LeaderboardPanel';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { ApiClientError, createGroup, fetchGroupLeaderboard, joinGroup } from '@/lib/api';
import { cn } from '@/lib/utils';
import { useAppStore } from '@/stores/useAppStore';
import { useExerciseStore } from '@/stores/useExerciseStore';
import {
  toMyGroupFromCreated,
  toMyGroupFromJoin,
  useGroupStore,
  type MyGroup,
} from '@/stores/useGroupStore';
import type { LeaderboardResponse } from '@/types';
import {
  buildLocalLeaderboard,
  copyInviteCode,
  generateInviteCode,
  type GroupCreateFormValues,
} from '@/utils/groupValidation';

const CODE_NOT_FOUND_MESSAGE = 'Kode grup tidak ditemukan. Periksa kembali kode undangan Anda.';

export function LeaderboardPage() {
  const user = useAppStore((state) => state.user);
  const authProvider = useAppStore((state) => state.authProvider);
  const dailyStreak = useAppStore((state) => state.dailyStreak);

  const groupUserId = useGroupStore((state) => state.userId);
  const myGroup = useGroupStore((state) => state.myGroup);
  const saveGroup = useGroupStore((state) => state.saveGroup);

  const lastLog = useExerciseStore((state) => state.lastLog);

  const isDemoLocal = authProvider === 'demo-local';
  // Cache hanya milik pengguna yang sama (pola resolveOwnAssessment untuk perangkat bersama).
  const ownedGroup = myGroup && groupUserId === user?.id ? myGroup : null;
  const ownedLog = lastLog && lastLog.user_id === user?.id ? lastLog : null;

  const [leaderboard, setLeaderboard] = useState<LeaderboardResponse | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isLocalFallback, setIsLocalFallback] = useState(false);
  const [isJoinOpen, setIsJoinOpen] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);

  const buildLocalBoard = useCallback(
    (group: MyGroup): LeaderboardResponse =>
      buildLocalLeaderboard({
        groupId: group.id,
        groupName: group.name,
        inviteCode: group.invite_code,
        userId: user?.id ?? 'demo-local',
        fullName: user?.full_name ?? 'Pengguna ErgoPulse',
        dailyStreak,
        weeklyMet: ownedLog?.weekly.weekly_met ?? 0,
        weeklyStretchMin: 0,
      }),
    [dailyStreak, ownedLog, user],
  );

  const loadLeaderboard = useCallback(
    async (code: string) => {
      setIsLoading(true);
      setError(null);
      try {
        const data = await fetchGroupLeaderboard(code);
        setLeaderboard(data);
        setIsLocalFallback(false);
      } catch (loadError) {
        // Fallback khusus Mode Demo Lokal: tampilkan data perangkat ini, bukan error keras.
        if (isDemoLocal && ownedGroup) {
          setLeaderboard(buildLocalBoard(ownedGroup));
          setIsLocalFallback(true);
          return;
        }
        setError(
          loadError instanceof ApiClientError
            ? loadError.message
            : 'Gagal memuat papan peringkat. Periksa koneksi server lalu coba lagi.',
        );
      } finally {
        setIsLoading(false);
      }
    },
    [buildLocalBoard, isDemoLocal, ownedGroup],
  );

  // Muat ulang saat grup berpindah ATAU setelah log latihan baru tersimpan (PRD: peringkat
  // terbarui setelah akun demo menyelesaikan Active Break / Micro-Exercise).
  useEffect(() => {
    if (ownedGroup) {
      void loadLeaderboard(ownedGroup.invite_code);
    } else {
      setLeaderboard(null);
      setError(null);
      setIsLocalFallback(false);
    }
  }, [loadLeaderboard, ownedGroup]);

  const handleCreateGroup = async (values: GroupCreateFormValues) => {
    setCreateError(null);
    try {
      const created = await createGroup({ name: values.name });
      saveGroup(user?.id ?? null, toMyGroupFromCreated(created));
      toast.success(`Grup "${created.name}" dibuat. Kode undangan: ${created.invite_code}`);
      await loadLeaderboard(created.invite_code);
    } catch (submitError) {
      if (isDemoLocal) {
        const localGroup: MyGroup = {
          id: `demo-group-${Date.now()}`,
          name: values.name,
          invite_code: generateInviteCode(),
          member_count: 1,
        };
        saveGroup(user?.id ?? null, localGroup);
        setLeaderboard(buildLocalBoard(localGroup));
        setIsLocalFallback(true);
        toast.info(
          `Mode Demo Lokal: grup "${localGroup.name}" dibuat dengan kode ${localGroup.invite_code}.`,
        );
        return;
      }
      const message =
        submitError instanceof ApiClientError
          ? submitError.message
          : 'Gagal membuat grup. Periksa koneksi server lalu coba lagi.';
      setCreateError(message);
      toast.error(message);
    }
  };

  /** Kembalikan true bila berhasil agar JoinGroupModal menutup dirinya. */
  const handleJoin = async (inviteCode: string): Promise<boolean> => {
    const normalized = inviteCode.trim().toUpperCase();
    try {
      const joined = await joinGroup({ invite_code: normalized });
      saveGroup(user?.id ?? null, toMyGroupFromJoin(joined));
      toast.success(
        joined.switched
          ? `Keanggotaan dipindah ke grup ${joined.group_name}.`
          : `Berhasil bergabung ke grup ${joined.group_name}!`,
      );
      await loadLeaderboard(joined.invite_code);
      return true;
    } catch (joinError) {
      if (isDemoLocal) {
        const localGroup: MyGroup = {
          id: `demo-group-${Date.now()}`,
          name: 'Grup Demo Lokal',
          invite_code: normalized,
          member_count: 1,
        };
        saveGroup(user?.id ?? null, localGroup);
        setLeaderboard(buildLocalBoard(localGroup));
        setIsLocalFallback(true);
        toast.info(`Mode Demo Lokal: terhubung ke kode ${normalized} (data perangkat ini).`);
        return true;
      }
      if (joinError instanceof ApiClientError && joinError.status === 404) {
        toast.error(CODE_NOT_FOUND_MESSAGE);
      } else {
        toast.error(
          joinError instanceof ApiClientError
            ? joinError.message
            : 'Gagal bergabung ke grup. Periksa koneksi server lalu coba lagi.',
        );
      }
      return false;
    }
  };

  const handleCopyOwnedCode = async () => {
    if (!ownedGroup) return;
    const copiedOk = await copyInviteCode(ownedGroup.invite_code);
    if (copiedOk) {
      toast.success(`Kode grup ${ownedGroup.invite_code} disalin.`);
    } else {
      toast.error(`Gagal menyalin kode. Salin manual: ${ownedGroup.invite_code}`);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50">
      <TopNavbar />

      <main className="mx-auto max-w-6xl space-y-6 px-4 py-8 sm:px-6">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h1 className="text-2xl font-semibold text-slate-900">Peer-Support Leaderboard</h1>
            <p className="mt-1 text-sm leading-relaxed text-slate-600">
              Buat atau gabung grup dengan kode 6 karakter, lalu bersaing sehat lewat MET-menit,
              menit peregangan, dan daily streak mingguan.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {isDemoLocal ? (
              <Badge className="border-violet-200 bg-violet-50 text-violet-700">
                Mode Demo Lokal
              </Badge>
            ) : null}
            <Badge>
              <ShieldCheck className="h-3.5 w-3.5" />
              Fitur 7 • Peer-Support &amp; Streak Leaderboard
            </Badge>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          <div className="lg:col-span-7">
            <LeaderboardPanel
              leaderboard={leaderboard}
              isLoading={isLoading}
              error={error}
              currentUserId={user?.id}
              isLocalFallback={isLocalFallback}
              onRetry={() => {
                if (ownedGroup) void loadLeaderboard(ownedGroup.invite_code);
              }}
            />
          </div>

          <div
            className={cn(
              'space-y-6 lg:col-span-5',
              !ownedGroup && 'order-first lg:order-none',
            )}
          >
            {ownedGroup ? (
              <Card>
                <CardHeader className="pb-4">
                  <div className="flex items-center gap-3">
                    <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-teal-50 text-teal-600">
                      <UsersRound className="h-5 w-5" />
                    </span>
                    <div>
                      <CardTitle>Grup Anda</CardTitle>
                      <CardDescription>Bagikan kode agar teman bergabung.</CardDescription>
                    </div>
                  </div>
                </CardHeader>
                <CardContent className="space-y-4">
                  <div className="rounded-xl border border-teal-100 bg-teal-50/50 p-4">
                    <p className="text-xs text-slate-500">Nama grup</p>
                    <p className="text-sm font-semibold text-slate-900">{ownedGroup.name}</p>
                    <p className="mt-3 text-xs text-slate-500">Kode undangan</p>
                    <div className="mt-1 flex flex-wrap items-center gap-2">
                      <span className="rounded-lg border border-teal-200 bg-white px-3 py-1.5 font-mono text-lg font-bold tracking-[0.3em] text-teal-700">
                        {ownedGroup.invite_code}
                      </span>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => void handleCopyOwnedCode()}
                      >
                        <Copy className="h-3.5 w-3.5" />
                        Salin Kode
                      </Button>
                    </div>
                    <p className="mt-3 text-xs tabular-nums text-slate-500">
                      {ownedGroup.member_count} anggota
                    </p>
                  </div>

                  <p className="flex items-start gap-2 text-xs leading-relaxed text-slate-500">
                    <Info className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                    1 pengguna hanya tergabung dalam 1 grup aktif. Bergabung ke grup lain akan
                    memindahkan keanggotaan Anda.
                  </p>

                  <Button
                    type="button"
                    variant="outline"
                    className="w-full"
                    onClick={() => setIsJoinOpen(true)}
                  >
                    <UserPlus className="h-4 w-4" />
                    Gabung Grup Lain
                  </Button>
                </CardContent>
              </Card>
            ) : (
              <>
                <CreateGroupCard onSubmit={handleCreateGroup} submitError={createError} />
                <Card>
                  <CardHeader className="pb-4">
                    <div className="flex items-center gap-3">
                      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-teal-50 text-teal-600">
                        <UserPlus className="h-5 w-5" />
                      </span>
                      <div>
                        <CardTitle>Punya Kode Undangan?</CardTitle>
                        <CardDescription>
                          Masukkan kode 6 karakter dari teman Anda untuk ikut bersaing.
                        </CardDescription>
                      </div>
                    </div>
                  </CardHeader>
                  <CardContent>
                    <Button
                      type="button"
                      variant="outline"
                      className="w-full"
                      onClick={() => setIsJoinOpen(true)}
                    >
                      <UsersRound className="h-4 w-4" />
                      Gabung Grup
                    </Button>
                  </CardContent>
                </Card>
              </>
            )}
          </div>
        </div>
      </main>

      {isJoinOpen ? (
        <JoinGroupModal onClose={() => setIsJoinOpen(false)} onSubmit={handleJoin} />
      ) : null}
    </div>
  );
}

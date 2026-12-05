import { useState } from 'react';
import {
  Check,
  ClipboardList,
  Copy,
  Eye,
  EyeOff,
  KeyRound,
  ShieldCheck,
  UserCheck,
} from 'lucide-react';
import { Link } from 'react-router-dom';
import { toast } from 'sonner';
import { HealthStatusCard } from '@/components/HealthStatusCard';
import { PostureCam } from '@/components/PostureCam';
import { TopNavbar } from '@/components/layout/TopNavbar';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { useBackendHealth } from '@/hooks/useBackendHealth';
import { ACCESS_TOKEN_STORAGE_KEY } from '@/lib/supabase';
import { useAppStore } from '@/stores/useAppStore';
import { useLbpStore } from '@/stores/useLbpStore';
import { resolveOwnAssessment } from '@/utils/lbpValidation';

function maskJwtToken(token: string): string {
  if (token.length <= 36) return token;
  return `${token.slice(0, 22)}...${token.slice(-14)}`;
}

export function WorkspacePage() {
  const [revealToken, setRevealToken] = useState(false);
  const [copied, setCopied] = useState(false);

  const user = useAppStore((state) => state.user);
  const accessToken = useAppStore((state) => state.accessToken);
  const authProvider = useAppStore((state) => state.authProvider);
  const { backendHealth, isCheckingHealth, refreshHealth } = useBackendHealth(true);
  const latestAssessment = useLbpStore((state) => state.latestAssessment);
  const assessment = resolveOwnAssessment(latestAssessment, user?.id);

  const handleCopyToken = async () => {
    if (!accessToken) return;
    try {
      await navigator.clipboard.writeText(accessToken);
      setCopied(true);
      toast.success('Bearer JWT berhasil disalin ke clipboard.');
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      toast.error('Tidak dapat menyalin token ke clipboard.');
    }
  };

  return (
    <div className="min-h-screen bg-slate-50">
      <TopNavbar />

      <main className="mx-auto max-w-6xl space-y-6 px-4 py-8 sm:px-6">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h1 className="text-2xl font-semibold text-slate-900">
              Live Workspace — Posture Guard
            </h1>
            <p className="mt-1 text-sm leading-relaxed text-slate-600">
              Pantau postur duduk secara real-time 100% di browser tanpa mengirim video ke server.
            </p>
          </div>
          <Badge>
            <ShieldCheck className="h-3.5 w-3.5" />
            Fitur 3 • AI Posture Guard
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
          <div className="lg:col-span-7">
            <PostureCam />
          </div>

          <div className="space-y-6 lg:col-span-5">
            <Card>
              <CardHeader className="pb-4">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <UserCheck className="h-5 w-5 text-teal-600" />
                    <CardTitle>Status Sesi &amp; JWT</CardTitle>
                  </div>
                  <Badge variant={authProvider === 'supabase' ? 'success' : 'warning'}>
                    {authProvider === 'supabase' ? 'Supabase JWT' : 'Demo Lokal JWT'}
                  </Badge>
                </div>
                <CardDescription>
                  Token otomatis disisipkan pada header{' '}
                  <code className="rounded bg-slate-100 px-1.5 py-0.5 text-xs text-slate-700">
                    Authorization: Bearer &lt;JWT&gt;
                  </code>
                </CardDescription>
              </CardHeader>

              <CardContent className="space-y-4">
                <dl className="space-y-2.5 rounded-xl border border-slate-200/80 bg-slate-50/70 p-4 text-sm">
                  <div className="flex items-center justify-between gap-3">
                    <dt className="text-slate-500">Nama</dt>
                    <dd className="font-medium text-slate-900">{user?.full_name ?? '—'}</dd>
                  </div>
                  <div className="flex items-center justify-between gap-3">
                    <dt className="text-slate-500">Email</dt>
                    <dd className="font-medium text-slate-900">{user?.email ?? '—'}</dd>
                  </div>
                  <div className="flex items-center justify-between gap-3">
                    <dt className="text-slate-500">Peran</dt>
                    <dd className="font-medium capitalize text-slate-900">{user?.role ?? '—'}</dd>
                  </div>
                  <div className="flex items-center justify-between gap-3">
                    <dt className="text-slate-500">User ID</dt>
                    <dd className="truncate font-mono text-xs text-slate-700">{user?.id ?? '—'}</dd>
                  </div>
                </dl>

                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="flex items-center gap-1.5 text-xs font-medium text-slate-600">
                      <KeyRound className="h-3.5 w-3.5 text-teal-600" />
                      Token JWT ({ACCESS_TOKEN_STORAGE_KEY})
                    </span>
                    <button
                      type="button"
                      onClick={() => setRevealToken((prev) => !prev)}
                      className="inline-flex items-center gap-1 text-xs font-medium text-teal-600 hover:text-teal-700"
                    >
                      {revealToken ? (
                        <>
                          <EyeOff className="h-3.5 w-3.5" />
                          Sembunyikan
                        </>
                      ) : (
                        <>
                          <Eye className="h-3.5 w-3.5" />
                          Tampilkan
                        </>
                      )}
                    </button>
                  </div>

                  <div className="break-all rounded-xl border border-slate-200 bg-slate-50 p-3 font-mono text-xs text-slate-700">
                    {accessToken
                      ? revealToken
                        ? accessToken
                        : maskJwtToken(accessToken)
                      : 'Token belum tersedia'}
                  </div>

                  <Button
                    type="button"
                    variant="outline"
                    className="w-full"
                    disabled={!accessToken}
                    onClick={() => void handleCopyToken()}
                  >
                    {copied ? (
                      <>
                        <Check className="h-4 w-4 text-emerald-600" />
                        JWT Tersalin
                      </>
                    ) : (
                      <>
                        <Copy className="h-4 w-4" />
                        Salin Bearer JWT
                      </>
                    )}
                  </Button>
                </div>
              </CardContent>
            </Card>

            <HealthStatusCard
              variant="detailed"
              health={backendHealth}
              isChecking={isCheckingHealth}
              onRefresh={() => void refreshHealth(true)}
            />
          </div>
        </div>
      </main>
    </div>
  );
}

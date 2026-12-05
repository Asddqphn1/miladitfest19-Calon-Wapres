import { Activity, AlertCircle, CheckCircle2, RefreshCw, Server } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { API_BASE_URL } from '@/lib/api';
import type { HealthCheckResult } from '@/types';

interface HealthStatusCardProps {
  variant?: 'compact' | 'detailed';
  health: HealthCheckResult | null;
  isChecking: boolean;
  onRefresh: () => void;
}

export function HealthStatusCard({
  variant = 'compact',
  health,
  isChecking,
  onRefresh,
}: HealthStatusCardProps) {
  const isOk = Boolean(health?.ok);
  const endpointUrl = health?.endpoint ?? `${API_BASE_URL}/health`;

  if (variant === 'compact') {
    return (
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200/80 bg-white px-4 py-3 shadow-sm">
        <div className="flex items-center gap-2.5">
          <span
            className={
              isChecking
                ? 'h-2.5 w-2.5 animate-pulse rounded-full bg-amber-500'
                : isOk
                  ? 'h-2.5 w-2.5 rounded-full bg-emerald-500'
                  : 'h-2.5 w-2.5 rounded-full bg-rose-600'
            }
          />
          <div className="text-xs">
            <p className="font-medium text-slate-800">
              Backend FastAPI{' '}
              <span className="font-mono text-[11px] text-slate-500">GET /health</span>
            </p>
            <p className="tabular-nums text-slate-500">
              {isChecking
                ? 'Memeriksa koneksi ke server...'
                : isOk
                  ? `Terhubung • HTTP ${health?.httpStatus ?? 200} OK (${health?.latencyMs ?? 0} ms)`
                  : health?.httpStatus
                    ? `HTTP ${health.httpStatus} • Perlu perhatian`
                    : 'Belum terhubung (pastikan server port 8000 aktif)'}
            </p>
          </div>
        </div>

        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={onRefresh}
          disabled={isChecking}
          className="h-8 gap-1.5 rounded-xl px-2.5 text-xs"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${isChecking ? 'animate-spin' : ''}`} />
          Cek
        </Button>
      </div>
    );
  }

  return (
    <Card>
      <CardHeader className="flex flex-row items-start justify-between gap-4 space-y-0 pb-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <Server className="h-5 w-5 text-teal-600" />
            <CardTitle>Status Koneksi Backend FastAPI</CardTitle>
          </div>
          <CardDescription>
            Verifikasi langsung endpoint{' '}
            <code className="rounded bg-slate-100 px-1.5 py-0.5 text-xs text-slate-700">
              GET {endpointUrl}
            </code>
          </CardDescription>
        </div>

        <Badge variant={isChecking ? 'warning' : isOk ? 'success' : 'danger'}>
          {isChecking ? (
            <>
              <RefreshCw className="h-3.5 w-3.5 animate-spin" />
              Memeriksa
            </>
          ) : isOk ? (
            <>
              <CheckCircle2 className="h-3.5 w-3.5" />
              <span className="tabular-nums">{health?.httpStatus ?? 200} OK</span>
            </>
          ) : (
            <>
              <AlertCircle className="h-3.5 w-3.5" />
              Offline / Error
            </>
          )}
        </Badge>
      </CardHeader>

      <CardContent className="space-y-4">
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
          <div className="rounded-xl border border-slate-200/80 bg-slate-50/70 p-3">
            <p className="text-xs font-medium text-slate-500">Status HTTP</p>
            <p className="mt-1 text-lg font-semibold tabular-nums text-slate-900">
              {health?.httpStatus ? `${health.httpStatus} ${health.ok ? 'OK' : ''}` : '—'}
            </p>
          </div>

          <div className="rounded-xl border border-slate-200/80 bg-slate-50/70 p-3">
            <p className="text-xs font-medium text-slate-500">Latensi</p>
            <p className="mt-1 text-lg font-semibold tabular-nums text-slate-900">
              {health?.latencyMs !== null && health?.latencyMs !== undefined
                ? `${health.latencyMs} ms`
                : '—'}
            </p>
          </div>

          <div className="col-span-2 rounded-xl border border-slate-200/80 bg-slate-50/70 p-3 sm:col-span-1">
            <p className="text-xs font-medium text-slate-500">Terakhir Dicek</p>
            <p className="mt-1 text-sm font-medium tabular-nums text-slate-900">
              {health?.checkedAt
                ? new Date(health.checkedAt).toLocaleTimeString('id-ID')
                : 'Belum dicek'}
            </p>
          </div>
        </div>

        {isOk && health?.data ? (
          <div className="space-y-1.5">
            <p className="flex items-center gap-1.5 text-xs font-medium text-slate-600">
              <Activity className="h-3.5 w-3.5 text-emerald-600" />
              Payload Respons Server
            </p>
            <pre className="overflow-x-auto rounded-xl border border-emerald-200/80 bg-emerald-50/50 p-3 text-xs text-slate-800">
              {JSON.stringify(health.data, null, 2)}
            </pre>
          </div>
        ) : (
          <div className="rounded-xl border border-rose-200 bg-rose-50/70 p-3.5 text-xs leading-relaxed text-rose-700">
            <p className="font-semibold">Backend FastAPI belum merespons 200 OK.</p>
            <p className="mt-1">
              {health?.error ??
                'Jalankan server FastAPI di http://localhost:8000 dengan CORS yang mengizinkan http://localhost:5173, lalu klik tombol uji ulang.'}
            </p>
          </div>
        )}

        <div className="flex justify-end">
          <Button type="button" onClick={onRefresh} disabled={isChecking}>
            <RefreshCw className={`h-4 w-4 ${isChecking ? 'animate-spin' : ''}`} />
            {isChecking ? 'Menguji Koneksi...' : 'Uji Ulang GET /health'}
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}

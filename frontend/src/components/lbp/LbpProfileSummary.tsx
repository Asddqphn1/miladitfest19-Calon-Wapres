import { ClipboardList, UserCheck } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { useAppStore } from '@/stores/useAppStore';
import type { LbpAssessment } from '@/types';
import { RISK_BADGE_VARIANT, WHO_WEEKLY_MET_TARGET, isLbpRedFlag } from '@/utils/lbpValidation';

export function LbpProfileSummary({ assessment }: { assessment: LbpAssessment | null }) {
  const user = useAppStore((state) => state.user);

  return (
    <Card>
      <CardHeader className="pb-4">
        <div className="flex items-center gap-2">
          <UserCheck className="h-5 w-5 text-teal-600" />
          <CardTitle>Ringkasan Profil</CardTitle>
        </div>
        <CardDescription>Status skrining baseline terbaru Anda.</CardDescription>
      </CardHeader>

      <CardContent className="space-y-4">
        <dl className="space-y-2.5 rounded-xl border border-slate-200/80 bg-slate-50/70 p-4 text-sm">
          <div className="flex items-center justify-between gap-3">
            <dt className="text-slate-500">Nama</dt>
            <dd className="text-right font-medium text-slate-900">{user?.full_name ?? '—'}</dd>
          </div>
          <div className="flex items-center justify-between gap-3">
            <dt className="text-slate-500">Peran</dt>
            <dd className="font-medium capitalize text-slate-900">{user?.role ?? '—'}</dd>
          </div>
          <div className="flex items-center justify-between gap-3">
            <dt className="text-slate-500">Risiko LBP</dt>
            <dd>
              {assessment ? (
                <Badge variant={RISK_BADGE_VARIANT[isLbpRedFlag(assessment) ? 'Tinggi' : assessment.risk_level]}>
                  {isLbpRedFlag(assessment) ? 'Tinggi • Red-Flag' : assessment.risk_level}
                </Badge>
              ) : (
                <span className="text-sm text-slate-500">Belum diskrining</span>
              )}
            </dd>
          </div>
          {assessment ? (
            <>
              <div className="flex items-center justify-between gap-3">
                <dt className="text-slate-500">Duduk / nyeri</dt>
                <dd className="font-medium tabular-nums text-slate-900">
                  {assessment.sitting_hours.toLocaleString('id-ID')} jam • {assessment.pain_scale}/10
                </dd>
              </div>
              <div className="flex items-center justify-between gap-3">
                <dt className="text-slate-500">MET vs WHO</dt>
                <dd className="font-medium tabular-nums text-slate-900">
                  {assessment.ipaq_met.toLocaleString('id-ID')} / {WHO_WEEKLY_MET_TARGET}
                </dd>
              </div>
            </>
          ) : null}
        </dl>

        {assessment ? (
          <p className="text-xs leading-relaxed text-slate-500">
            Skrining terakhir tersimpan di Supabase. Ulangi skrining bila pola duduk atau aktivitas
            Anda berubah.
          </p>
        ) : (
          <div className="flex items-start gap-2.5 rounded-xl border border-dashed border-slate-300 bg-white p-3.5">
            <ClipboardList className="mt-0.5 h-4 w-4 shrink-0 text-slate-400" />
            <p className="text-xs leading-relaxed text-slate-500">
              Anda belum melakukan skrining. Isi form skrining: badge risiko LBP, perbandingan MET
              terhadap target WHO, dan 2 rekomendasi latihan akan tampil di ringkasan ini.
            </p>
          </div>
        )}
      </CardContent>
    </Card>
  );
}

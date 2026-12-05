import { useState } from 'react';
import { ShieldCheck } from 'lucide-react';
import { toast } from 'sonner';
import { LbpProfileSummary } from '@/components/lbp/LbpProfileSummary';
import { LbpRiskCard } from '@/components/lbp/LbpRiskCard';
import { LbpScreeningForm } from '@/components/lbp/LbpScreeningForm';
import { TopNavbar } from '@/components/layout/TopNavbar';
import { Badge } from '@/components/ui/badge';
import { ApiClientError, createLbpAssessment } from '@/lib/api';
import { useAppStore } from '@/stores/useAppStore';
import { useLbpStore } from '@/stores/useLbpStore';
import {
  resolveOwnAssessment,
  toLbpAssessmentRequest,
  type LbpScreeningFormValues,
} from '@/utils/lbpValidation';

export function ScreeningLbpPage() {
  const user = useAppStore((state) => state.user);
  const latestAssessment = useLbpStore((state) => state.latestAssessment);
  const saveAssessment = useLbpStore((state) => state.saveAssessment);
  const [submitError, setSubmitError] = useState<string | null>(null);

  const assessment = resolveOwnAssessment(latestAssessment, user?.id);

  const handleSubmit = async (values: LbpScreeningFormValues) => {
    setSubmitError(null);
    try {
      const result = await createLbpAssessment(toLbpAssessmentRequest(values));
      saveAssessment(result);
      toast.success(`Skrining tersimpan. Risiko LBP Anda: ${result.risk_level}.`);
    } catch (error) {
      const message =
        error instanceof ApiClientError
          ? error.message
          : 'Gagal menyimpan skrining. Pastikan server FastAPI aktif lalu coba lagi.';
      setSubmitError(message);
      toast.error(message);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50">
      <TopNavbar />

      <main className="mx-auto max-w-6xl space-y-6 px-4 py-8 sm:px-6">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h1 className="text-2xl font-semibold text-slate-900">Kalkulator Risiko LBP</h1>
            <p className="mt-1 text-sm leading-relaxed text-slate-600">
              Skrining baseline 4 parameter: durasi duduk, postur REBA sederhana, aktivitas
              mingguan, dan skala nyeri.
            </p>
          </div>
          <Badge>
            <ShieldCheck className="h-3.5 w-3.5" />
            Fitur 2 • Skrining Baseline LBP
          </Badge>
        </div>

        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          <div className="lg:col-span-7">
            <LbpScreeningForm onSubmit={handleSubmit} submitError={submitError} />
          </div>

          <div className="space-y-6 lg:col-span-5">
            {assessment ? <LbpRiskCard assessment={assessment} /> : null}
            <LbpProfileSummary assessment={assessment} />
          </div>
        </div>
      </main>
    </div>
  );
}

import { useState } from 'react';
import { ShieldCheck } from 'lucide-react';
import { toast } from 'sonner';
import { AiCoachCard } from '@/components/AiCoachCard';
import { LbpProfileSummary } from '@/components/lbp/LbpProfileSummary';
import { LbpRiskCard } from '@/components/lbp/LbpRiskCard';
import { LbpScreeningForm } from '@/components/lbp/LbpScreeningForm';
import { TopNavbar } from '@/components/layout/TopNavbar';
import { Badge } from '@/components/ui/badge';
import { ApiClientError, createLbpAssessment } from '@/lib/api';
import { useAppStore } from '@/stores/useAppStore';
import { useLbpStore } from '@/stores/useLbpStore';
import {
  buildLocalLbpAssessmentFallback,
  isLbpRedFlag,
  resolveOwnAssessment,
  toLbpAssessmentRequest,
  type LbpScreeningFormValues,
} from '@/utils/lbpValidation';

export function ScreeningLbpPage() {
  const user = useAppStore((state) => state.user);
  const authProvider = useAppStore((state) => state.authProvider);
  const goodPosturePct = useAppStore((state) => state.good_posture_pct);
  const slouchCount = useAppStore((state) => state.slouch_count);
  const lastFocusSession = useAppStore((state) => state.lastFocusSession);
  const requestCoachAdvice = useAppStore((state) => state.requestCoachAdvice);

  const latestAssessment = useLbpStore((state) => state.latestAssessment);
  const saveAssessment = useLbpStore((state) => state.saveAssessment);
  const [submitError, setSubmitError] = useState<string | null>(null);

  const assessment = resolveOwnAssessment(latestAssessment, user?.id);

  const defaultCoachRequest = {
    sitting_hours: assessment?.sitting_hours ?? 6,
    good_posture_pct: lastFocusSession?.good_posture_pct ?? goodPosturePct,
    slouch_count: lastFocusSession?.slouch_count ?? slouchCount,
    pain_scale: assessment?.pain_scale ?? 0,
    weekly_met: assessment?.ipaq_met ?? 0,
    has_red_flag_symptoms: Boolean(assessment?.has_red_flag_symptoms || assessment?.is_red_flag),
  };

  const handleSubmit = async (values: LbpScreeningFormValues) => {
    setSubmitError(null);
    const requestPayload = toLbpAssessmentRequest(values);
    try {
      const result = await createLbpAssessment(requestPayload);
      saveAssessment(result);

      const redFlagActive = isLbpRedFlag(result);
      if (redFlagActive) {
        toast.warning(
          'Red-Flag Safety Gate Aktif: latihan fisik dikunci. Segera periksakan diri ke dokter atau fisioterapis.',
        );
      } else {
        toast.success(`Skrining tersimpan. Risiko LBP Anda: ${result.risk_level}.`);
      }

      void requestCoachAdvice({
        sitting_hours: result.sitting_hours,
        good_posture_pct: lastFocusSession?.good_posture_pct ?? goodPosturePct,
        slouch_count: lastFocusSession?.slouch_count ?? slouchCount,
        pain_scale: result.pain_scale,
        weekly_met: result.ipaq_met,
        has_red_flag_symptoms: Boolean(
          result.has_red_flag_symptoms || values.hasRedFlagSymptoms || redFlagActive,
        ),
      });
    } catch (error) {
      if (authProvider === 'demo-local') {
        const localResult = buildLocalLbpAssessmentFallback(
          requestPayload,
          user?.id ?? 'demo-local',
        );
        saveAssessment(localResult);

        const redFlagActive = isLbpRedFlag(localResult);
        if (redFlagActive) {
          toast.warning(
            'Red-Flag Safety Gate Aktif (Mode Demo Lokal): latihan fisik dikunci demi keselamatan Anda.',
          );
        } else {
          toast.success(
            `Skrining tersimpan di Mode Demo Lokal. Risiko LBP Anda: ${localResult.risk_level}.`,
          );
        }

        void requestCoachAdvice({
          sitting_hours: localResult.sitting_hours,
          good_posture_pct: lastFocusSession?.good_posture_pct ?? goodPosturePct,
          slouch_count: lastFocusSession?.slouch_count ?? slouchCount,
          pain_scale: localResult.pain_scale,
          weekly_met: localResult.ipaq_met,
          has_red_flag_symptoms: Boolean(localResult.has_red_flag_symptoms || redFlagActive),
        });
        return;
      }

      const message =
        error instanceof ApiClientError
          ? error.message
          : 'Gagal menyimpan skrining. Pastikan server FastAPI aktif lalu coba lagi.';
      setSubmitError(message);
      toast.error(message);
    }
  };

  return (
    <div className="min-h-screen bg-canvas">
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
            Fitur 2 &amp; 5 • Skrining LBP + AI Coach
          </Badge>
        </div>

        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          <div className="lg:col-span-7">
            <LbpScreeningForm onSubmit={handleSubmit} submitError={submitError} />
          </div>

          <div className="space-y-6 lg:col-span-5">
            {assessment ? <LbpRiskCard assessment={assessment} /> : null}
            <AiCoachCard defaultRequest={defaultCoachRequest} />
            <LbpProfileSummary assessment={assessment} />
          </div>
        </div>
      </main>
    </div>
  );
}

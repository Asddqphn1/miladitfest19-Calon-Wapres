import { zodResolver } from '@hookform/resolvers/zod';
import {
  AlertCircle,
  Armchair,
  Calculator,
  Footprints,
  Gauge,
  Loader2,
  PersonStanding,
  ShieldAlert,
  Stethoscope,
} from 'lucide-react';
import { Controller, useForm } from 'react-hook-form';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { cn } from '@/lib/utils';
import {
  IPAQ_PRESETS,
  REBA_QUESTIONS,
  lbpScreeningSchema,
  type LbpScreeningFormValues,
  type RebaQuestionId,
} from '@/utils/lbpValidation';

interface LbpScreeningFormProps {
  onSubmit: (values: LbpScreeningFormValues) => Promise<void>;
  submitError: string | null;
}

function FieldError({ message }: { message?: string }) {
  if (!message) return null;
  return (
    <p className="mt-1.5 flex items-center gap-1.5 text-xs font-medium text-rose-600" role="alert">
      <AlertCircle className="h-3.5 w-3.5 shrink-0" />
      {message}
    </p>
  );
}

export function LbpScreeningForm({ onSubmit, submitError }: LbpScreeningFormProps) {
  const {
    control,
    formState: { errors, isSubmitting },
    handleSubmit,
    register,
    setValue,
    watch,
  } = useForm<LbpScreeningFormValues>({
    resolver: zodResolver(lbpScreeningSchema),
    mode: 'onTouched',
    defaultValues: {
      sitting_hours: undefined,
      neck_posture: undefined,
      trunk_posture: undefined,
      lower_back_support: undefined,
      ipaq_met: undefined,
      pain_scale: 0,
      hasRedFlagSymptoms: false,
    },
  });

  const rebaAnswers: Record<RebaQuestionId, number | undefined> = {
    neck_posture: watch('neck_posture'),
    trunk_posture: watch('trunk_posture'),
    lower_back_support: watch('lower_back_support'),
  };
  const rebaValues = Object.values(rebaAnswers);
  const rebaScore = rebaValues.every((value) => typeof value === 'number')
    ? rebaValues.reduce<number>((total, value) => total + (value ?? 0), 0)
    : null;
  const painScale = watch('pain_scale');
  const hasRedFlagSymptoms = watch('hasRedFlagSymptoms');
  const ipaqMet = watch('ipaq_met');
  const isRedFlagTriggered = (Number.isFinite(painScale) && painScale >= 7) || hasRedFlagSymptoms;

  return (
    <Card>
      <CardHeader className="pb-4">
        <div className="flex items-center gap-3">
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-teal-50 text-teal-600">
            <Stethoscope className="h-5 w-5" />
          </span>
          <div>
            <CardTitle>Form Skrining Baseline LBP</CardTitle>
            <CardDescription>
              4 parameter untuk menghitung estimasi risiko Low Back Pain Anda.
            </CardDescription>
          </div>
        </div>
      </CardHeader>

      <CardContent>
        <form className="space-y-7" onSubmit={handleSubmit(onSubmit)} noValidate>
          <section className="space-y-2.5">
            <div className="flex items-center gap-2">
              <Armchair className="h-4 w-4 text-teal-600" />
              <h3 className="text-sm font-semibold text-slate-900">1. Durasi duduk harian</h3>
            </div>
            <div className="flex items-center gap-3">
              <div className="w-40">
                <Label htmlFor="sitting_hours" className="sr-only">
                  Durasi duduk harian (jam)
                </Label>
                <Input
                  id="sitting_hours"
                  type="number"
                  inputMode="decimal"
                  min={0}
                  max={24}
                  step={0.5}
                  placeholder="cth. 8"
                  aria-invalid={Boolean(errors.sitting_hours)}
                  aria-describedby="sitting_hours-helper"
                  className={cn(
                    errors.sitting_hours ? 'border-rose-300 focus-visible:ring-rose-400' : null,
                  )}
                  {...register('sitting_hours', { valueAsNumber: true })}
                />
              </div>
              <span className="text-sm text-slate-500">jam per hari</span>
            </div>
            <p id="sitting_hours-helper" className="text-xs leading-relaxed text-slate-500">
              Total waktu duduk dalam sehari (kuliah, kerja, dan waktu luang). Nilai valid 0-24 jam.
            </p>
            <FieldError message={errors.sitting_hours?.message} />
          </section>

          <hr className="border-slate-100" />

          <section className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <PersonStanding className="h-4 w-4 text-teal-600" />
                <h3 className="text-sm font-semibold text-slate-900">
                  2. Postur duduk (REBA sederhana)
                </h3>
              </div>
              <span className="rounded-full border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-medium tabular-nums text-slate-600">
                Skor REBA: {rebaScore ?? '—'} / 15
              </span>
            </div>

            <figure className="overflow-hidden rounded-2xl border border-slate-200/80 bg-white shadow-sm">
              <img
                src="/reba-guide.jpg"
                alt="Panduan visual REBA sederhana: posisi leher, punggung atas dan bahu, serta dukungan punggung bawah saat duduk"
                width={1400}
                height={788}
                className="h-auto w-full"
              />
              <figcaption className="border-t border-slate-100 bg-slate-50/60 px-3.5 py-2 text-xs leading-relaxed text-slate-500">
                Cocokkan posisi duduk Anda saat ini dengan gambar, lalu pilih opsi yang paling
                mendekati di tiap pertanyaan.
              </figcaption>
            </figure>

            {REBA_QUESTIONS.map((question) => (
              <div key={question.id} className="space-y-2">
                <Label>{question.title}</Label>
                <p className="text-xs text-slate-500">{question.hint}</p>
                <Controller
                  control={control}
                  name={question.id}
                  render={({ field }) => (
                    <div className="grid gap-2" role="radiogroup" aria-label={question.title}>
                      {question.options.map((option) => {
                        const selected = field.value === option.value;
                        return (
                          <button
                            key={option.value}
                            type="button"
                            role="radio"
                            aria-checked={selected}
                            onClick={() => field.onChange(option.value)}
                            className={cn(
                              'rounded-xl border px-3.5 py-2.5 text-left text-sm transition-colors',
                              selected
                                ? 'border-teal-600 bg-teal-50 font-medium text-teal-900'
                                : 'border-slate-200 bg-white text-slate-700 hover:border-teal-300 hover:bg-teal-50/40',
                            )}
                          >
                            {option.label}
                          </button>
                        );
                      })}
                    </div>
                  )}
                />
                <FieldError message={errors[question.id]?.message} />
              </div>
            ))}
          </section>

          <hr className="border-slate-100" />

          <section className="space-y-2.5">
            <div className="flex items-center gap-2">
              <Footprints className="h-4 w-4 text-teal-600" />
              <h3 className="text-sm font-semibold text-slate-900">
                3. Aktivitas fisik mingguan (IPAQ/GPAQ)
              </h3>
            </div>
            <Label htmlFor="ipaq_met">Total aktivitas (MET-menit/minggu)</Label>
            <Input
              id="ipaq_met"
              type="number"
              inputMode="decimal"
              min={0}
              step={0.1}
              placeholder="cth. 600"
              aria-invalid={Boolean(errors.ipaq_met)}
              aria-describedby="ipaq_met-helper"
              className={cn(
                'w-48',
                errors.ipaq_met ? 'border-rose-300 focus-visible:ring-rose-400' : null,
              )}
              {...register('ipaq_met', { valueAsNumber: true })}
            />
            <div className="flex flex-wrap gap-2">
              {IPAQ_PRESETS.map((preset) => (
                <button
                  key={preset.label}
                  type="button"
                  onClick={() => setValue('ipaq_met', preset.met, { shouldValidate: true })}
                  className={cn(
                    'rounded-full border px-3 py-1 text-xs font-medium transition-colors',
                    ipaqMet === preset.met
                      ? 'border-teal-600 bg-teal-50 text-teal-700'
                      : 'border-slate-200 bg-white text-slate-600 hover:border-teal-300 hover:text-teal-700',
                  )}
                >
                  {preset.label}
                </button>
              ))}
            </div>
            <p id="ipaq_met-helper" className="text-xs leading-relaxed text-slate-500">
              Isi hasil kuesioner IPAQ/GPAQ Anda. Contoh: jalan kaki 30 menit x 5 hari x 3.3 MET =
              495 MET-menit. Target WHO minimal 600 MET-menit/minggu.
            </p>
            <FieldError message={errors.ipaq_met?.message} />
          </section>

          <hr className="border-slate-100" />

          <section className="space-y-2.5">
            <div className="flex items-center gap-2">
              <Gauge className="h-4 w-4 text-teal-600" />
              <h3 className="text-sm font-semibold text-slate-900">
                4. Skala nyeri punggung bawah
              </h3>
            </div>
            <div className="flex items-center gap-4">
              <input
                id="pain_scale"
                type="range"
                min={0}
                max={10}
                step={1}
                aria-label="Skala nyeri punggung bawah 0 sampai 10"
                className={cn(
                  'h-2 w-full cursor-pointer',
                  painScale >= 7 ? 'accent-rose-600' : 'accent-teal-600',
                )}
                {...register('pain_scale', { valueAsNumber: true })}
              />
              <span
                className={cn(
                  'w-10 shrink-0 text-right text-2xl font-bold tabular-nums',
                  painScale >= 7 ? 'text-rose-600' : 'text-slate-900',
                )}
              >
                {Number.isFinite(painScale) ? painScale : 0}
              </span>
            </div>
            <div className="flex justify-between text-xs text-slate-500">
              <span>0 - Tidak nyeri</span>
              <span>10 - Sangat nyeri</span>
            </div>
            <FieldError message={errors.pain_scale?.message} />

            <label
              htmlFor="hasRedFlagSymptoms"
              className={cn(
                'mt-2 flex cursor-pointer items-start gap-3 rounded-xl border p-3.5 transition-colors',
                hasRedFlagSymptoms
                  ? 'border-rose-300 bg-rose-50/80 text-rose-900'
                  : 'border-slate-200 bg-slate-50/60 text-slate-700 hover:border-rose-200 hover:bg-rose-50/40',
              )}
            >
              <input
                id="hasRedFlagSymptoms"
                type="checkbox"
                className="mt-0.5 h-4 w-4 shrink-0 cursor-pointer rounded border-slate-300 accent-rose-600"
                {...register('hasRedFlagSymptoms')}
              />
              <span className="text-xs leading-relaxed sm:text-sm">
                Saya merasakan nyeri menjalar ke kaki, kesemutan, atau mati rasa (tanda bahaya
                saraf)
              </span>
            </label>

            {isRedFlagTriggered ? (
              <div
                role="status"
                className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs leading-relaxed text-rose-800"
              >
                <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
                <span>
                  Indikasi <strong>Red-Flag Safety Gate</strong> terdeteksi. Saat disimpan,
                  rekomendasi latihan mandiri akan otomatis dikunci demi keselamatan Anda.
                </span>
              </div>
            ) : null}
          </section>

          {submitError ? (
            <div
              className="rounded-xl border border-rose-200 bg-rose-50/70 p-3.5 text-xs leading-relaxed text-rose-700"
              role="alert"
            >
              <p className="font-semibold">Skrining gagal disimpan.</p>
              <p className="mt-1">{submitError}</p>
            </div>
          ) : null}

          <Button type="submit" className="w-full" disabled={isSubmitting}>
            {isSubmitting ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Calculator className="h-4 w-4" />
            )}
            {isSubmitting ? 'Menghitung risiko...' : 'Hitung & Simpan Risiko LBP'}
          </Button>
        </form>
      </CardContent>
    </Card>
  );
}

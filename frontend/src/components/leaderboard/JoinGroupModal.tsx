import { zodResolver } from '@hookform/resolvers/zod';
import { Loader2, Users, X } from 'lucide-react';
import { useEffect } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { cn } from '@/lib/utils';
import { joinGroupSchema, type JoinGroupFormValues } from '@/utils/groupValidation';

interface JoinGroupModalProps {
  onClose: () => void;
  /**
   * Dipanggil dengan kode yang sudah dinormalisasi (huruf kapital).
   * Kembalikan true bila berhasil agar modal ditutup; false agar pengguna memperbaiki kode.
   */
  onSubmit: (inviteCode: string) => Promise<boolean>;
}

export function JoinGroupModal({ onClose, onSubmit }: JoinGroupModalProps) {
  const {
    control,
    formState: { errors, isSubmitting },
    handleSubmit,
  } = useForm<JoinGroupFormValues>({
    resolver: zodResolver(joinGroupSchema),
    mode: 'onTouched',
    defaultValues: { invite_code: '' },
  });

  // Escape menutup modal selama tidak sedang mengirim (pola ExercisePlayerModal).
  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !isSubmitting) onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isSubmitting, onClose]);

  const submit = async (values: JoinGroupFormValues) => {
    const succeeded = await onSubmit(values.invite_code);
    if (succeeded) onClose();
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="join-group-title"
      className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-teal-950/90 p-4 backdrop-blur-md"
    >
      <div className="my-auto w-full max-w-md rounded-2xl border border-teal-200/40 bg-white p-6 shadow-xl sm:p-8">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-teal-50 text-teal-600">
              <Users className="h-5 w-5" />
            </span>
            <div>
              <h2 id="join-group-title" className="text-lg font-semibold text-slate-900">
                Gabung Grup
              </h2>
              <p className="mt-0.5 text-xs text-slate-500">
                Masukkan kode undangan 6 karakter dari teman Anda.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={isSubmitting}
            aria-label="Tutup dialog gabung grup"
            className="rounded-xl p-1.5 text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-600 disabled:opacity-50"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form className="mt-6 space-y-4" onSubmit={handleSubmit(submit)} noValidate>
          <div className="space-y-2">
            <Label htmlFor="invite_code">Kode undangan grup</Label>
            <Controller
              control={control}
              name="invite_code"
              render={({ field }) => (
                <Input
                  {...field}
                  id="invite_code"
                  type="text"
                  inputMode="text"
                  autoComplete="off"
                  autoCapitalize="characters"
                  maxLength={20}
                  placeholder="cth. ERG94X"
                  aria-invalid={Boolean(errors.invite_code)}
                  aria-describedby={errors.invite_code ? 'invite_code-error' : undefined}
                  className={cn(
                    'font-mono uppercase tracking-[0.3em]',
                    errors.invite_code
                      ? 'border-rose-300 focus-visible:ring-rose-400'
                      : undefined,
                  )}
                  onChange={(event) => field.onChange(event.target.value.toUpperCase())}
                />
              )}
            />
            {errors.invite_code ? (
              <p
                id="invite_code-error"
                className="text-xs font-medium text-rose-600"
                role="alert"
              >
                {errors.invite_code.message}
              </p>
            ) : (
              <p className="text-xs leading-relaxed text-slate-500">
                1 pengguna hanya tergabung dalam 1 grup aktif. Bergabung ke grup lain akan
                memindahkan keanggotaan Anda.
              </p>
            )}
          </div>

          <div className="flex justify-end gap-2.5 border-t border-slate-100 pt-4">
            <Button type="button" variant="ghost" disabled={isSubmitting} onClick={onClose}>
              Batal
            </Button>
            <Button type="submit" disabled={isSubmitting}>
              {isSubmitting ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Memeriksa kode...
                </>
              ) : (
                <>
                  <Users className="h-4 w-4" />
                  Gabung Grup
                </>
              )}
            </Button>
          </div>
        </form>
      </div>
    </div>
  );
}
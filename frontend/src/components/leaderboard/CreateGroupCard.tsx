import { zodResolver } from '@hookform/resolvers/zod';
import { Loader2, UsersRound } from 'lucide-react';
import { useForm } from 'react-hook-form';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { cn } from '@/lib/utils';
import { groupCreateSchema, type GroupCreateFormValues } from '@/utils/groupValidation';

interface CreateGroupCardProps {
  onSubmit: (values: GroupCreateFormValues) => Promise<void>;
  submitError: string | null;
}

export function CreateGroupCard({ onSubmit, submitError }: CreateGroupCardProps) {
  const {
    formState: { errors, isSubmitting },
    handleSubmit,
    register,
  } = useForm<GroupCreateFormValues>({
    resolver: zodResolver(groupCreateSchema),
    mode: 'onTouched',
    defaultValues: { name: '' },
  });

  return (
    <Card>
      <CardHeader className="pb-4">
        <div className="flex items-center gap-3">
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-teal-50 text-teal-600">
            <UsersRound className="h-5 w-5" />
          </span>
          <div>
            <CardTitle>Buat Grup Baru</CardTitle>
            <CardDescription>
              Buat grup, bagikan kode 6 karakternya, dan ajak teman bersaing sehat.
            </CardDescription>
          </div>
        </div>
      </CardHeader>

      <CardContent>
        <form className="space-y-4" onSubmit={handleSubmit(onSubmit)} noValidate>
          <div className="space-y-2">
            <Label htmlFor="group_name">Nama grup</Label>
            <Input
              id="group_name"
              type="text"
              autoComplete="off"
              maxLength={80}
              placeholder="cth. Tim Skripsi TI UIR"
              aria-invalid={Boolean(errors.name)}
              aria-describedby={errors.name ? 'group_name-error' : undefined}
              className={cn(errors.name ? 'border-rose-300 focus-visible:ring-rose-400' : undefined)}
              {...register('name')}
            />
            {errors.name ? (
              <p id="group_name-error" className="text-xs font-medium text-rose-600" role="alert">
                {errors.name.message}
              </p>
            ) : (
              <p className="text-xs leading-relaxed text-slate-500">
                Nama grup 2-80 karakter. Anda otomatis menjadi anggota pertama.
              </p>
            )}
          </div>

          {submitError ? (
            <div
              className="rounded-xl border border-rose-200 bg-rose-50/70 p-3.5 text-xs leading-relaxed text-rose-700"
              role="alert"
            >
              <p className="font-semibold">Grup gagal dibuat.</p>
              <p className="mt-1">{submitError}</p>
            </div>
          ) : null}

          <Button type="submit" className="w-full" disabled={isSubmitting}>
            {isSubmitting ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <UsersRound className="h-4 w-4" />
            )}
            {isSubmitting ? 'Membuat grup...' : 'Buat Grup & Dapatkan Kode'}
          </Button>
        </form>
      </CardContent>
    </Card>
  );
}
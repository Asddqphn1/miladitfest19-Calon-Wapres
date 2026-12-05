import { useState } from 'react';
import { zodResolver } from '@hookform/resolvers/zod';
import { Eye, EyeOff, Loader2, UserPlus } from 'lucide-react';
import { useForm } from 'react-hook-form';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { registerSchema, type RegisterFormValues } from '@/utils/authValidation';

interface RegisterInputProps {
  onRegister: (values: RegisterFormValues) => Promise<void> | void;
  isSubmitting: boolean;
  disabled?: boolean;
}

export function RegisterInput({
  onRegister,
  isSubmitting,
  disabled = false,
}: RegisterInputProps) {
  const [showPassword, setShowPassword] = useState(false);

  const {
    register,
    handleSubmit,
    watch,
    setValue,
    formState: { errors },
  } = useForm<RegisterFormValues>({
    resolver: zodResolver(registerSchema),
    defaultValues: {
      full_name: '',
      role: 'mahasiswa',
      gender: null,
      email: '',
      password: '',
      confirmPassword: '',
    },
  });

  const selectedRole = watch('role');
  const selectedGender = watch('gender');

  const handleFormSubmit = handleSubmit(async (values) => {
    await onRegister(values);
  });

  return (
    <form onSubmit={handleFormSubmit} noValidate className="space-y-4">
      <div className="space-y-1.5">
        <Label htmlFor="register-full-name">Nama Lengkap</Label>
        <Input
          id="register-full-name"
          type="text"
          autoComplete="name"
          placeholder="Contoh: Aisyah Putri"
          aria-invalid={Boolean(errors.full_name)}
          disabled={isSubmitting || disabled}
          {...register('full_name')}
        />
        {errors.full_name && (
          <p className="text-xs font-medium text-rose-600">{errors.full_name.message}</p>
        )}
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div className="space-y-1.5">
          <Label>Peran Aktivitas</Label>
          <div className="grid grid-cols-2 gap-2">
            {(['mahasiswa', 'pekerja'] as const).map((roleOption) => {
              const active = selectedRole === roleOption;
              return (
                <button
                  key={roleOption}
                  type="button"
                  disabled={isSubmitting || disabled}
                  onClick={() => setValue('role', roleOption, { shouldValidate: true })}
                  className={`h-10 rounded-xl border px-3 text-xs font-medium capitalize transition-colors ${
                    active
                      ? 'border-teal-600 bg-teal-50 text-teal-800'
                      : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                  }`}
                >
                  {roleOption}
                </button>
              );
            })}
          </div>
          {errors.role && (
            <p className="text-xs font-medium text-rose-600">{errors.role.message}</p>
          )}
        </div>

        <div className="space-y-1.5">
          <Label>Jenis Kelamin (Opsional)</Label>
          <div className="grid grid-cols-2 gap-2">
            {[
              { value: 'L' as const, label: 'Laki-laki' },
              { value: 'P' as const, label: 'Perempuan' },
            ].map((item) => {
              const active = selectedGender === item.value;
              return (
                <button
                  key={item.value}
                  type="button"
                  disabled={isSubmitting || disabled}
                  onClick={() =>
                    setValue('gender', active ? null : item.value, { shouldValidate: true })
                  }
                  className={`h-10 rounded-xl border px-2 text-xs font-medium transition-colors ${
                    active
                      ? 'border-teal-600 bg-teal-50 text-teal-800'
                      : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
          </div>
        </div>
      </div>

      <div className="space-y-1.5">
        <Label htmlFor="register-email">Email</Label>
        <Input
          id="register-email"
          type="email"
          autoComplete="email"
          placeholder="nama@kampus.ac.id"
          aria-invalid={Boolean(errors.email)}
          disabled={isSubmitting || disabled}
          {...register('email')}
        />
        {errors.email && (
          <p className="text-xs font-medium text-rose-600">{errors.email.message}</p>
        )}
      </div>

      <div className="space-y-1.5">
        <Label htmlFor="register-password">Kata Sandi</Label>
        <div className="relative">
          <Input
            id="register-password"
            type={showPassword ? 'text' : 'password'}
            autoComplete="new-password"
            placeholder="Minimal 6 karakter"
            className="pr-10"
            aria-invalid={Boolean(errors.password)}
            disabled={isSubmitting || disabled}
            {...register('password')}
          />
          <button
            type="button"
            onClick={() => setShowPassword((prev) => !prev)}
            className="absolute inset-y-0 right-0 flex items-center px-3 text-slate-400 hover:text-slate-600"
            aria-label={showPassword ? 'Sembunyikan kata sandi' : 'Lihat kata sandi'}
          >
            {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
          </button>
        </div>
        {errors.password && (
          <p className="text-xs font-medium text-rose-600">{errors.password.message}</p>
        )}
      </div>

      <div className="space-y-1.5">
        <Label htmlFor="register-confirm-password">Konfirmasi Kata Sandi</Label>
        <Input
          id="register-confirm-password"
          type={showPassword ? 'text' : 'password'}
          autoComplete="new-password"
          placeholder="Ulangi kata sandi"
          aria-invalid={Boolean(errors.confirmPassword)}
          disabled={isSubmitting || disabled}
          {...register('confirmPassword')}
        />
        {errors.confirmPassword && (
          <p className="text-xs font-medium text-rose-600">{errors.confirmPassword.message}</p>
        )}
      </div>

      <Button type="submit" size="lg" className="w-full" disabled={isSubmitting || disabled}>
        {isSubmitting ? (
          <>
            <Loader2 className="h-4 w-4 animate-spin" />
            Mendaftarkan Akun...
          </>
        ) : (
          <>
            <UserPlus className="h-4 w-4" />
            Buat Akun ErgoPulse
          </>
        )}
      </Button>
    </form>
  );
}

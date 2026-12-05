import { useState } from 'react';
import { zodResolver } from '@hookform/resolvers/zod';
import { Eye, EyeOff, Loader2, LogIn } from 'lucide-react';
import { useForm } from 'react-hook-form';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { loginSchema, type LoginFormValues } from '@/utils/authValidation';

interface LoginInputProps {
  onLogin: (values: LoginFormValues) => Promise<void> | void;
  isSubmitting: boolean;
  disabled?: boolean;
}

export function LoginInput({ onLogin, isSubmitting, disabled = false }: LoginInputProps) {
  const [showPassword, setShowPassword] = useState(false);

  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<LoginFormValues>({
    resolver: zodResolver(loginSchema),
    defaultValues: {
      email: '',
      password: '',
    },
  });

  const handleFormSubmit = handleSubmit(async (values) => {
    await onLogin(values);
  });

  return (
    <form onSubmit={handleFormSubmit} noValidate className="space-y-4">
      <div className="space-y-1.5">
        <Label htmlFor="login-email">Email</Label>
        <Input
          id="login-email"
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
        <Label htmlFor="login-password">Kata Sandi</Label>
        <div className="relative">
          <Input
            id="login-password"
            type={showPassword ? 'text' : 'password'}
            autoComplete="current-password"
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

      <Button type="submit" size="lg" className="w-full" disabled={isSubmitting || disabled}>
        {isSubmitting ? (
          <>
            <Loader2 className="h-4 w-4 animate-spin" />
            Memproses Login...
          </>
        ) : (
          <>
            <LogIn className="h-4 w-4" />
            Masuk dengan Email
          </>
        )}
      </Button>
    </form>
  );
}

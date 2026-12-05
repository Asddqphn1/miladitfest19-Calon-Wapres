import { AlertTriangle } from 'lucide-react';
import { Link, useNavigate } from 'react-router-dom';
import { toast } from 'sonner';
import { AuthLayout } from '@/components/auth/AuthLayout';
import { LoginInput } from '@/components/auth/LoginInput';
import { QuickDemoCard } from '@/components/auth/QuickDemoCard';
import { isSupabaseConfigured } from '@/lib/supabase';
import { useAppStore } from '@/stores/useAppStore';
import type { LoginFormValues } from '@/utils/authValidation';

export function LoginPage() {
  const navigate = useNavigate();
  const isAuthSubmitting = useAppStore((state) => state.isAuthSubmitting);
  const isDemoSubmitting = useAppStore((state) => state.isDemoSubmitting);
  const loginWithEmail = useAppStore((state) => state.loginWithEmail);
  const loginQuickDemo = useAppStore((state) => state.loginQuickDemo);

  const handleLogin = async (values: LoginFormValues) => {
    const result = await loginWithEmail(values);
    if (result.ok) {
      toast.success(result.message);
      navigate('/workspace', { replace: true });
      return;
    }
    toast.error(result.message);
  };

  const handleQuickDemo = async () => {
    const result = await loginQuickDemo();
    if (result.ok) {
      toast.success(result.message);
      navigate('/workspace', { replace: true });
      return;
    }
    toast.error(result.message);
  };

  return (
    <AuthLayout
      activeTab="login"
      title="Masuk ke ErgoPulse"
      description="Pantau postur duduk sehat dan jaga ritme fokus belajar atau kerja Anda."
    >
      <QuickDemoCard
        isLoading={isDemoSubmitting}
        disabled={isAuthSubmitting}
        onDemoLogin={() => void handleQuickDemo()}
      />

      <div className="relative flex items-center py-1">
        <div className="flex-grow border-t border-slate-200" />
        <span className="mx-3 flex-shrink text-xs font-medium text-slate-400">
          atau masuk dengan email
        </span>
        <div className="flex-grow border-t border-slate-200" />
      </div>

      {!isSupabaseConfigured && (
        <div className="flex items-start gap-2.5 rounded-xl border border-amber-200 bg-amber-50/80 p-3 text-xs leading-relaxed text-amber-800">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
          <div>
            <p className="font-semibold">Konfigurasi Supabase (.env) belum diisi</p>
            <p className="mt-0.5">
              Salin <code className="rounded bg-amber-100 px-1">.env.example</code> ke{' '}
              <code className="rounded bg-amber-100 px-1">.env</code> untuk mengaktifkan Login/Register
              Supabase Auth, atau klik <strong>Quick Demo Login</strong> di atas.
            </p>
          </div>
        </div>
      )}

      <LoginInput
        onLogin={handleLogin}
        isSubmitting={isAuthSubmitting}
        disabled={isDemoSubmitting}
      />

      <p className="text-center text-xs text-slate-500">
        Belum punya akun?{' '}
        <Link to="/register" className="font-semibold text-teal-600 hover:text-teal-700">
          Daftar gratis di sini
        </Link>
      </p>
    </AuthLayout>
  );
}

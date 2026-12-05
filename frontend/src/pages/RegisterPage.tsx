import { useState } from 'react';
import { AlertTriangle, MailCheck } from 'lucide-react';
import { Link, useNavigate } from 'react-router-dom';
import { toast } from 'sonner';
import { AuthLayout } from '@/components/auth/AuthLayout';
import { QuickDemoCard } from '@/components/auth/QuickDemoCard';
import { RegisterInput } from '@/components/auth/RegisterInput';
import { Button } from '@/components/ui/button';
import { isSupabaseConfigured } from '@/lib/supabase';
import { useAppStore } from '@/stores/useAppStore';
import type { RegisterFormValues } from '@/utils/authValidation';

export function RegisterPage() {
  const navigate = useNavigate();
  const [confirmationMessage, setConfirmationMessage] = useState<string | null>(null);

  const isAuthSubmitting = useAppStore((state) => state.isAuthSubmitting);
  const isDemoSubmitting = useAppStore((state) => state.isDemoSubmitting);
  const registerWithEmail = useAppStore((state) => state.registerWithEmail);
  const loginQuickDemo = useAppStore((state) => state.loginQuickDemo);

  const handleRegister = async (values: RegisterFormValues) => {
    setConfirmationMessage(null);
    const result = await registerWithEmail(values);

    if (result.ok && result.needsEmailConfirmation) {
      setConfirmationMessage(result.message);
      toast.info(result.message);
      return;
    }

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
      activeTab="register"
      title="Buat Akun ErgoPulse"
      description="Daftar dalam hitungan detik untuk menyimpan progres postur dan aktivitas sehat Anda."
    >
      {confirmationMessage ? (
        <div className="space-y-4 rounded-2xl border border-emerald-200 bg-emerald-50/70 p-4 text-center">
          <div className="mx-auto flex h-10 w-10 items-center justify-center rounded-full bg-emerald-100 text-emerald-700">
            <MailCheck className="h-5 w-5" />
          </div>
          <div className="space-y-1">
            <p className="text-sm font-semibold text-emerald-950">Cek Email Konfirmasi Anda</p>
            <p className="text-xs leading-relaxed text-emerald-800">{confirmationMessage}</p>
          </div>
          <Button asChild className="w-full">
            <Link to="/login">Kembali ke Halaman Login</Link>
          </Button>
        </div>
      ) : (
        <>
          {!isSupabaseConfigured && (
            <div className="flex items-start gap-2.5 rounded-xl border border-amber-200 bg-amber-50/80 p-3 text-xs leading-relaxed text-amber-800">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
              <div>
                <p className="font-semibold">Konfigurasi Supabase (.env) belum diisi</p>
                <p className="mt-0.5">
                  Pendaftaran akun membutuhkan kredensial Supabase di{' '}
                  <code className="rounded bg-amber-100 px-1">.env</code>. Anda tetap dapat mencoba
                  aplikasi lewat <strong>Quick Demo Login</strong> di bawah.
                </p>
              </div>
            </div>
          )}

          <RegisterInput
            onRegister={handleRegister}
            isSubmitting={isAuthSubmitting}
            disabled={isDemoSubmitting}
          />
        </>
      )}

      <div className="relative flex items-center py-1">
        <div className="flex-grow border-t border-slate-200" />
        <span className="mx-3 flex-shrink text-xs font-medium text-slate-400">
          ingin langsung mencoba?
        </span>
        <div className="flex-grow border-t border-slate-200" />
      </div>

      <QuickDemoCard
        isLoading={isDemoSubmitting}
        disabled={isAuthSubmitting}
        onDemoLogin={() => void handleQuickDemo()}
      />

      <p className="text-center text-xs text-slate-500">
        Sudah memiliki akun?{' '}
        <Link to="/login" className="font-semibold text-teal-600 hover:text-teal-700">
          Masuk di sini
        </Link>
      </p>
    </AuthLayout>
  );
}

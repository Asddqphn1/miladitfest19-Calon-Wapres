import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { HeartPulse, ShieldCheck } from 'lucide-react';
import { HealthStatusCard } from '@/components/HealthStatusCard';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { useBackendHealth } from '@/hooks/useBackendHealth';

interface AuthLayoutProps {
  activeTab: 'login' | 'register';
  title: string;
  description: string;
  children: ReactNode;
}

export function AuthLayout({ activeTab, title, description, children }: AuthLayoutProps) {
  const { backendHealth, isCheckingHealth, refreshHealth } = useBackendHealth(true);

  return (
    <div className="flex min-h-screen flex-col justify-between bg-slate-50 px-4 py-8 sm:px-6 lg:px-8">
      <div className="mx-auto flex w-full max-w-md flex-col gap-5">
        <div className="flex flex-col items-center text-center">
          <div className="flex items-center gap-2.5">
            <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-teal-600 text-white shadow-sm">
              <HeartPulse className="h-6 w-6" />
            </div>
            <div className="text-left">
              <span className="block text-xl font-bold tracking-tight text-slate-900">
                ErgoPulse
              </span>
              <span className="block text-xs font-medium text-slate-500">
                Ergonomic Study &amp; Work Companion
              </span>
            </div>
          </div>

          <Badge className="mt-4">
            <ShieldCheck className="h-3.5 w-3.5" />
            100% On-Device AI • 0 KB Video Keluar Browser
          </Badge>
        </div>

        <Card>
          <CardHeader className="space-y-4 pb-4">
            <div className="grid grid-cols-2 rounded-xl bg-slate-100 p-1">
              <Link
                to="/login"
                className={`rounded-lg py-2 text-center text-sm font-medium transition-all ${
                  activeTab === 'login'
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-500 hover:text-slate-800'
                }`}
              >
                Masuk
              </Link>
              <Link
                to="/register"
                className={`rounded-lg py-2 text-center text-sm font-medium transition-all ${
                  activeTab === 'register'
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-500 hover:text-slate-800'
                }`}
              >
                Daftar Akun
              </Link>
            </div>

            <div className="space-y-1">
              <CardTitle className="text-xl">{title}</CardTitle>
              <CardDescription>{description}</CardDescription>
            </div>
          </CardHeader>

          <CardContent className="space-y-5">{children}</CardContent>
        </Card>

        <HealthStatusCard
          variant="compact"
          health={backendHealth}
          isChecking={isCheckingHealth}
          onRefresh={() => void refreshHealth(true)}
        />
      </div>

      <footer className="mt-8 text-center text-xs text-slate-500">
        ErgoPulse • Calm Digital Health &amp; Wellness (SDG 3)
      </footer>
    </div>
  );
}

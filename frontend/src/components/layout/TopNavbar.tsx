import { HeartPulse, LogOut, ShieldCheck, Sparkles } from 'lucide-react';
import { NavLink, useNavigate } from 'react-router-dom';
import { toast } from 'sonner';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { useAppStore } from '@/stores/useAppStore';

export function TopNavbar() {
  const navigate = useNavigate();
  const user = useAppStore((state) => state.user);
  const authProvider = useAppStore((state) => state.authProvider);
  const backendHealth = useAppStore((state) => state.backendHealth);
  const demoMode = useAppStore((state) => state.demoMode);
  const toggleDemoMode = useAppStore((state) => state.toggleDemoMode);
  const logout = useAppStore((state) => state.logout);

  const handleToggleDemoMode = () => {
    const nextState = !demoMode;
    toggleDemoMode();
    toast.info(
      nextState
        ? 'Demo Mode aktif: Timer fokus 15 dtk & gerakan Active Break 5 dtk.'
        : 'Demo Mode dimatikan: Timer fokus kembali ke standar 5 menit.',
    );
  };

  const handleLogout = async () => {
    await logout();
    toast.success('Anda telah keluar dari sesi ErgoPulse.');
    navigate('/login', { replace: true });
  };

  return (
    <header className="sticky top-0 z-20 border-b border-slate-200/80 bg-white/90 backdrop-blur-md">
      <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-4 px-4 sm:px-6">
        <div className="flex items-center gap-3">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-teal-600 text-white shadow-sm">
            <HeartPulse className="h-5 w-5" />
          </div>
          <div>
            <span className="block text-base font-bold tracking-tight text-slate-900">
              ErgoPulse
            </span>
            <span className="hidden text-xs text-slate-500 sm:block">
              Smart Ergonomic Companion
            </span>
          </div>
        </div>

        <nav className="flex items-center gap-0.5 sm:gap-1" aria-label="Navigasi utama">
          <NavLink
            to="/workspace"
            className={({ isActive }) =>
              cn(
                'rounded-xl px-2 py-1.5 text-xs font-medium transition-colors sm:px-2.5 sm:text-sm',
                isActive
                  ? 'bg-teal-50 text-teal-700'
                  : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900',
              )
            }
          >
            Workspace
          </NavLink>
          <NavLink
            to="/screening-lbp"
            className={({ isActive }) =>
              cn(
                'rounded-xl px-2 py-1.5 text-xs font-medium transition-colors sm:px-2.5 sm:text-sm',
                isActive
                  ? 'bg-teal-50 text-teal-700'
                  : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900',
              )
            }
          >
            Skrining LBP
          </NavLink>
          <NavLink
            to="/micro-exercise"
            className={({ isActive }) =>
              cn(
                'rounded-xl px-2 py-1.5 text-xs font-medium transition-colors sm:px-2.5 sm:text-sm',
                isActive
                  ? 'bg-teal-50 text-teal-700'
                  : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900',
              )
            }
          >
            Micro-Exercise
          </NavLink>
          <NavLink
            to="/leaderboard"
            className={({ isActive }) =>
              cn(
                'rounded-xl px-2 py-1.5 text-xs font-medium transition-colors sm:px-2.5 sm:text-sm',
                isActive
                  ? 'bg-teal-50 text-teal-700'
                  : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900',
              )
            }
          >
            Leaderboard
          </NavLink>
        </nav>

        <div className="flex items-center gap-2 sm:gap-3">
          <button
            type="button"
            onClick={handleToggleDemoMode}
            aria-pressed={demoMode}
            title="Percepat timer fokus 5 menit menjadi 15 detik untuk demo"
            className={cn(
              'inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-semibold transition-colors',
              demoMode
                ? 'border-violet-300 bg-violet-100 text-violet-800 shadow-sm'
                : 'border-slate-200 bg-slate-50 text-slate-600 hover:border-teal-300 hover:bg-teal-50 hover:text-teal-700',
            )}
          >
            <Sparkles className="h-3.5 w-3.5" />
            <span>Demo Mode</span>
            <span className="tabular-nums opacity-80">15 dtk</span>
          </button>

          <Badge variant={backendHealth?.ok ? 'success' : 'neutral'} className="hidden lg:inline-flex">
            <ShieldCheck className="h-3.5 w-3.5" />
            <span className="tabular-nums">
              {backendHealth?.ok
                ? `API ${backendHealth.httpStatus} OK`
                : 'API Belum Terverifikasi'}
            </span>
          </Badge>

          {user && (
            <div className="hidden text-right md:block">
              <p className="text-sm font-medium text-slate-900">{user.full_name}</p>
              <p className="text-xs capitalize text-slate-500">
                {user.role} • {authProvider === 'supabase' ? 'Supabase Auth' : 'Demo Lokal'}
              </p>
            </div>
          )}

          <Button type="button" variant="outline" size="sm" onClick={handleLogout}>
            <LogOut className="h-4 w-4" />
            Keluar
          </Button>
        </div>
      </div>
    </header>
  );
}

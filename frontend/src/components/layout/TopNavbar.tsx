import { useState } from 'react';
import {
  ClipboardCheck,
  Dumbbell,
  HeartPulse,
  LayoutDashboard,
  LogOut,
  Menu,
  Sparkles,
  Trophy,
  X,
} from 'lucide-react';
import { NavLink, useNavigate } from 'react-router-dom';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { useAppStore } from '@/stores/useAppStore';

const NAV_ITEMS = [
  { to: '/workspace', label: 'Workspace', icon: LayoutDashboard },
  { to: '/screening-lbp', label: 'Skrining LBP', icon: ClipboardCheck },
  { to: '/micro-exercise', label: 'Micro-Exercise', icon: Dumbbell },
  { to: '/leaderboard', label: 'Leaderboard', icon: Trophy },
] as const;

export function TopNavbar() {
  const navigate = useNavigate();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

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
    setMobileMenuOpen(false);
    await logout();
    toast.success('Anda telah keluar dari sesi ErgoPulse.');
    navigate('/login', { replace: true });
  };

  const userInitial = (user?.full_name?.trim().charAt(0) || 'E').toUpperCase();

  return (
    <header className="sticky top-0 z-20 border-b border-line bg-canvas/95 backdrop-blur-md">
      <div className="mx-auto flex h-[68px] max-w-6xl items-center justify-between gap-3 px-4 sm:px-6 lg:gap-5">
        {/* Kiri: Brand Mark ErgoPulse dengan proporsi ikon + judul yang tegas */}
        <NavLink
          to="/workspace"
          className="group flex shrink-0 items-center gap-3 rounded-xl py-1 pr-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sage"
        >
          <div className="relative flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-sage text-white shadow-sm transition-colors group-hover:bg-sage-hover">
            <HeartPulse className="h-5 w-5" />
            <span
              aria-hidden="true"
              className="absolute -right-0.5 -top-0.5 h-2.5 w-2.5 rounded-full border-2 border-canvas bg-highlight"
            />
          </div>
          <div className="leading-tight">
            <span className="block text-[15px] font-bold tracking-tight text-ink">
              ErgoPulse
            </span>
            <span className="hidden text-[11px] font-medium text-ink-muted xl:block">
              Ergonomic Companion
            </span>
          </div>
        </NavLink>

        {/* Tengah: Track Navigasi Desktop dengan padding lega & pemisah visual jelas */}
        <nav
          className="hidden items-center gap-1.5 rounded-2xl border border-line bg-surface p-1.5 md:flex"
          aria-label="Navigasi utama"
        >
          {NAV_ITEMS.map(({ to, label, icon: Icon }) => (
            <NavLink
              key={to}
              to={to}
              className={({ isActive }) =>
                cn(
                  'inline-flex items-center gap-2 whitespace-nowrap rounded-xl px-3.5 py-2 text-sm leading-none transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sage',
                  isActive
                    ? 'bg-sage font-semibold text-white shadow-sm'
                    : 'font-medium text-ink-secondary hover:bg-mint-soft hover:text-ink',
                )
              }
            >
              <Icon className="hidden h-4 w-4 shrink-0 lg:block" />
              <span>{label}</span>
            </NavLink>
          ))}
        </nav>

        {/* Kanan: Cluster Aksi & Profil seragam tinggi h-9 */}
        <div className="flex shrink-0 items-center gap-2 sm:gap-2.5">
          <button
            type="button"
            onClick={handleToggleDemoMode}
            aria-pressed={demoMode}
            title="Percepat timer fokus 5 menit menjadi 15 detik untuk demo"
            className={cn(
              'inline-flex h-9 items-center gap-1.5 whitespace-nowrap rounded-xl border px-3 text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sage',
              demoMode
                ? 'border-[#E5B530] bg-highlight-soft text-ink shadow-sm'
                : 'border-line bg-surface text-ink-secondary hover:border-sage/40 hover:bg-mint-tint hover:text-ink',
            )}
          >
            <Sparkles
              className={cn('h-3.5 w-3.5 shrink-0', demoMode ? 'text-[#B5830F]' : 'text-sage')}
            />
            <span className="hidden sm:inline">Demo Mode</span>
            <span
              className={cn(
                'rounded-md px-1.5 py-0.5 text-[11px] font-semibold tabular-nums',
                demoMode ? 'bg-highlight/50 text-ink' : 'bg-mint-soft text-sage-hover',
              )}
            >
              15 dtk
            </span>
          </button>

          {user && (
            <div
              className="hidden h-9 items-center gap-2.5 rounded-xl border border-line bg-surface pl-1.5 pr-3 lg:flex"
              title={
                backendHealth?.ok
                  ? `API ${backendHealth.httpStatus} OK • ${user.role}`
                  : `API belum terverifikasi • ${user.role}`
              }
            >
              <div className="relative flex h-6 w-6 shrink-0 items-center justify-center rounded-lg bg-mint-soft text-xs font-bold text-sage-hover">
                {userInitial}
                <span
                  aria-hidden="true"
                  className={cn(
                    'absolute -bottom-0.5 -right-0.5 h-2 w-2 rounded-full border border-surface',
                    backendHealth?.ok ? 'bg-sage' : 'bg-highlight',
                  )}
                />
              </div>
              <div className="max-w-[132px] leading-tight">
                <p className="truncate text-xs font-semibold text-ink">{user.full_name}</p>
                <p className="truncate text-[10px] capitalize text-ink-muted">
                  {user.role} • {authProvider === 'supabase' ? 'Supabase' : 'Demo'}
                </p>
              </div>
            </div>
          )}

          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={handleLogout}
            className="h-9 rounded-xl px-3"
          >
            <LogOut className="h-4 w-4 shrink-0" />
            <span className="hidden sm:inline">Keluar</span>
          </Button>

          {/* Toggle Menu Mobile (< md) */}
          <button
            type="button"
            onClick={() => setMobileMenuOpen((prev) => !prev)}
            aria-expanded={mobileMenuOpen}
            aria-label={mobileMenuOpen ? 'Tutup menu navigasi' : 'Buka menu navigasi'}
            className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-line bg-surface text-ink transition-colors hover:bg-mint-tint md:hidden"
          >
            {mobileMenuOpen ? <X className="h-4 w-4" /> : <Menu className="h-4 w-4" />}
          </button>
        </div>
      </div>

      {/* Dropdown Navigasi Mobile agar menu tidak bertumpuk di layar sempit */}
      {mobileMenuOpen && (
        <div className="border-t border-line bg-canvas px-4 py-3 md:hidden">
          <nav className="grid grid-cols-2 gap-2" aria-label="Navigasi mobile">
            {NAV_ITEMS.map(({ to, label, icon: Icon }) => (
              <NavLink
                key={to}
                to={to}
                onClick={() => setMobileMenuOpen(false)}
                className={({ isActive }) =>
                  cn(
                    'flex items-center gap-2 rounded-xl px-3 py-2.5 text-sm leading-none transition-colors',
                    isActive
                      ? 'bg-sage font-semibold text-white shadow-sm'
                      : 'border border-line bg-surface font-medium text-ink-secondary hover:bg-mint-tint hover:text-ink',
                  )
                }
              >
                <Icon className="h-4 w-4 shrink-0" />
                <span className="truncate">{label}</span>
              </NavLink>
            ))}
          </nav>

          {user && (
            <div className="mt-3 flex items-center justify-between rounded-xl border border-line bg-surface px-3 py-2 text-xs">
              <div className="min-w-0">
                <p className="truncate font-semibold text-ink">{user.full_name}</p>
                <p className="capitalize text-ink-muted">
                  {user.role} • {authProvider === 'supabase' ? 'Supabase Auth' : 'Demo Lokal'}
                </p>
              </div>
              <span
                className={cn(
                  'shrink-0 rounded-full px-2.5 py-0.5 text-[11px] font-medium tabular-nums',
                  backendHealth?.ok
                    ? 'bg-mint-soft text-sage-hover'
                    : 'bg-highlight-soft text-highlight-foreground',
                )}
              >
                {backendHealth?.ok ? `API ${backendHealth.httpStatus} OK` : 'API Offline'}
              </span>
            </div>
          )}
        </div>
      )}
    </header>
  );
}

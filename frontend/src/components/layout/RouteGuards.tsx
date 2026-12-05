import type { ReactNode } from 'react';
import { Loader2 } from 'lucide-react';
import { Navigate } from 'react-router-dom';
import { useAppStore } from '@/stores/useAppStore';

interface RouteGuardProps {
  children: ReactNode;
}

function AuthLoadingScreen() {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center gap-3 bg-slate-50 px-4">
      <Loader2 className="h-7 w-7 animate-spin text-teal-600" />
      <p className="text-sm font-medium text-slate-600">Memverifikasi sesi ErgoPulse...</p>
    </div>
  );
}

export function ProtectedRoute({ children }: RouteGuardProps) {
  const user = useAppStore((state) => state.user);
  const accessToken = useAppStore((state) => state.accessToken);
  const isAuthInitializing = useAppStore((state) => state.isAuthInitializing);

  if (isAuthInitializing) {
    return <AuthLoadingScreen />;
  }

  if (!user || !accessToken) {
    return <Navigate to="/login" replace />;
  }

  return <>{children}</>;
}

export function PublicOnlyRoute({ children }: RouteGuardProps) {
  const user = useAppStore((state) => state.user);
  const accessToken = useAppStore((state) => state.accessToken);
  const isAuthInitializing = useAppStore((state) => state.isAuthInitializing);

  if (isAuthInitializing) {
    return <AuthLoadingScreen />;
  }

  if (user && accessToken) {
    return <Navigate to="/workspace" replace />;
  }

  return <>{children}</>;
}

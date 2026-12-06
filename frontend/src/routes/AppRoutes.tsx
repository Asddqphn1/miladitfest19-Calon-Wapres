import { Navigate, Route, Routes } from 'react-router-dom';
import { ProtectedRoute, PublicOnlyRoute } from '@/components/layout/RouteGuards';
import { LeaderboardPage } from '@/pages/LeaderboardPage';
import { LoginPage } from '@/pages/LoginPage';
import { MicroExercisePage } from '@/pages/MicroExercisePage';
import { RegisterPage } from '@/pages/RegisterPage';
import { ScreeningLbpPage } from '@/pages/ScreeningLbpPage';
import { WorkspacePage } from '@/pages/WorkspacePage';
import { useAppStore } from '@/stores/useAppStore';

function RootRedirect() {
  const user = useAppStore((state) => state.user);
  const accessToken = useAppStore((state) => state.accessToken);
  return <Navigate to={user && accessToken ? '/workspace' : '/login'} replace />;
}

export function AppRoutes() {
  return (
    <Routes>
      <Route path="/" element={<RootRedirect />} />
      <Route
        path="/login"
        element={
          <PublicOnlyRoute>
            <LoginPage />
          </PublicOnlyRoute>
        }
      />
      <Route
        path="/register"
        element={
          <PublicOnlyRoute>
            <RegisterPage />
          </PublicOnlyRoute>
        }
      />
      <Route
        path="/workspace"
        element={
          <ProtectedRoute>
            <WorkspacePage />
          </ProtectedRoute>
        }
      />
      <Route
        path="/screening-lbp"
        element={
          <ProtectedRoute>
            <ScreeningLbpPage />
          </ProtectedRoute>
        }
      />
      <Route
        path="/micro-exercise"
        element={
          <ProtectedRoute>
            <MicroExercisePage />
          </ProtectedRoute>
        }
      />
      <Route
        path="/leaderboard"
        element={
          <ProtectedRoute>
            <LeaderboardPage />
          </ProtectedRoute>
        }
      />
      <Route path="*" element={<RootRedirect />} />
    </Routes>
  );
}

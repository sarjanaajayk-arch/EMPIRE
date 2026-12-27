import type { ReactNode } from 'react';
import { Navigate } from 'react-router-dom';
import { Loader2 } from 'lucide-react';
import { getOnboardingRouteForStep, useAuth } from '../../context/AuthContext';

interface ProtectedRouteProps {
  children: ReactNode;
  requireOnboardingComplete?: boolean;
}

export function ProtectedRoute({
  children,
  requireOnboardingComplete = false,
}: ProtectedRouteProps) {
  const { ready, session, worker } = useAuth();

  if (!ready) {
    return (
      <div className="flex min-h-screen items-center justify-center app-ambient-bg text-[#00e09e]">
        <Loader2 className="h-7 w-7 animate-spin" aria-label="Loading session" />
      </div>
    );
  }

  if (!session || !worker) {
    return <Navigate to="/login" replace />;
  }

  if (requireOnboardingComplete && !worker.onboardingCompleted) {
    return <Navigate to={getOnboardingRouteForStep(worker.onboardingStep)} replace />;
  }

  return <>{children}</>;
}

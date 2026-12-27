import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AuthProvider, getOnboardingRouteForStep, useAuth } from './context/AuthContext';
import { ToastHost } from './components/ui/ToastHost';
import { ProtectedRoute } from './components/layout/ProtectedRoute';
import { LoginPage } from './pages/LoginPage';
import { WorkerProfileSetupPage } from './pages/onboarding/WorkerProfileSetupPage';
import { WorkerSkillMatrixPage } from './pages/onboarding/WorkerSkillMatrixPage';
import { WorkerCertificationsPage } from './pages/onboarding/WorkerCertificationsPage';
import { WorkerRadiusSetupPage } from './pages/onboarding/WorkerRadiusSetupPage';
import { HomePage } from './pages/HomePage';
import { JobDetailsPage } from './pages/JobDetailsPage';
import { ActivityPage } from './pages/ActivityPage';
import { ProfilePage } from './pages/ProfilePage';
import { SettingsPage } from './pages/SettingsPage';
import { HelpPage } from './pages/HelpPage';
import { LegalPage } from './pages/LegalPage';
import { OwnerProfilePage } from './pages/OwnerProfilePage';
import { Loader2 } from 'lucide-react';

function RootRedirect() {
  const { ready, session, worker } = useAuth();
  if (!ready) {
    return (
      <div className="flex min-h-screen items-center justify-center app-ambient-bg text-[#00e09e]">
        <Loader2 className="h-7 w-7 animate-spin" aria-label="Loading Style Expert" />
      </div>
    );
  }
  if (!session || !worker) {
    return <Navigate to="/login" replace />;
  }
  return (
    <Navigate
      to={
        worker.onboardingCompleted
          ? '/worker/home'
          : getOnboardingRouteForStep(worker.onboardingStep)
      }
      replace
    />
  );
}

export default function App() {
  return (
    <AuthProvider>
      <BrowserRouter>
        <ToastHost />
        <Routes>
          <Route path="/" element={<RootRedirect />} />
          <Route path="/login" element={<LoginPage />} />

          {/* 4-Step Worker Onboarding */}
          <Route
            path="/worker-profile-setup"
            element={
              <ProtectedRoute>
                <WorkerProfileSetupPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/worker-skill-matrix"
            element={
              <ProtectedRoute>
                <WorkerSkillMatrixPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/worker-certifications"
            element={
              <ProtectedRoute>
                <WorkerCertificationsPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/worker-radius-setup"
            element={
              <ProtectedRoute>
                <WorkerRadiusSetupPage />
              </ProtectedRoute>
            }
          />

          {/* Main Worker Application */}
          <Route
            path="/worker/home"
            element={
              <ProtectedRoute requireOnboardingComplete>
                <HomePage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/worker/job/:jobId"
            element={
              <ProtectedRoute requireOnboardingComplete>
                <JobDetailsPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/worker/activity"
            element={
              <ProtectedRoute requireOnboardingComplete>
                <ActivityPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/worker/profile"
            element={
              <ProtectedRoute requireOnboardingComplete>
                <ProfilePage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/worker/settings"
            element={
              <ProtectedRoute requireOnboardingComplete>
                <SettingsPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/worker/help"
            element={
              <ProtectedRoute requireOnboardingComplete>
                <HelpPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/owner-profile/:ownerId"
            element={
              <ProtectedRoute requireOnboardingComplete>
                <OwnerProfilePage />
              </ProtectedRoute>
            }
          />

          {/* Legal Guidelines */}
          <Route path="/legal/:type" element={<LegalPage />} />
          <Route path="/worker/terms" element={<LegalPage forcedTab="terms" />} />

          {/* Fallback */}
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </BrowserRouter>
    </AuthProvider>
  );
}

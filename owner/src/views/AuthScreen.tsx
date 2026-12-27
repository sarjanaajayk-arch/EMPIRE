import { AlertCircle, ShieldCheck, Zap } from 'lucide-react';
import { AppLogo } from '../components/AppLogo';
import { useAuth } from '../contexts/AuthContext';

export function AuthScreen() {
  const { signInWithGoogle, signingIn, authError, clearAuthError } = useAuth();

  return (
    <div className="min-h-screen ambient-hero-bg flex flex-col">
      <header className="flex items-center justify-between gap-8 px-6 py-5 lg:px-10">
        <div className="flex items-center gap-3 whitespace-nowrap shrink-0">
          <AppLogo size={32} />
          <span className="text-base font-bold tracking-tight text-[#eef5f2]">THE BEAST</span>
        </div>
        <div className="text-xs text-[#8fa49c] whitespace-nowrap shrink-0">Owner Portal</div>
      </header>

      <main className="flex flex-1 items-center justify-center px-6 py-10">
        <div className="w-full max-w-md rounded-2xl border border-white/10 bg-[#0e1311]/95 p-7 shadow-2xl sm:p-9">
          <div className="mx-auto mb-5 flex h-12 w-12 items-center justify-center rounded-xl border border-[#00f2ad]/25 bg-[#00f2ad]/10 text-[#00f2ad]">
            <ShieldCheck className="h-6 w-6" />
          </div>

          <h1 className="text-center text-2xl font-bold tracking-tight text-[#eef5f2] [text-wrap:balance]">
            Owner Quick Hire Hub
          </h1>
          <p className="mt-2.5 text-center text-sm leading-relaxed text-[#9ab0a7]">
            Sign in with your verified Google account to manage your salon profile, launch Quick Hire staffing requests, and track applicants in one place.
          </p>

          {authError && (
            <div
              role="alert"
              className="mt-5 flex items-start gap-2.5 rounded-xl border border-red-500/30 bg-red-500/10 px-3.5 py-2.5 text-xs text-red-200"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-400" />
              <div className="flex-1">{authError}</div>
              <button
                type="button"
                onClick={clearAuthError}
                className="text-red-300 underline hover:text-white"
              >
                Dismiss
              </button>
            </div>
          )}

          <button
            type="button"
            disabled={signingIn}
            onClick={() => void signInWithGoogle()}
            className="mt-7 flex h-12 w-full items-center justify-center gap-3 rounded-xl bg-[#00f2ad] px-5 text-sm font-bold text-[#04140f] transition-colors hover:bg-[#00d99b] disabled:cursor-not-allowed disabled:opacity-60 mint-glow"
          >
            <svg className="h-4 w-4" viewBox="0 0 24 24" aria-hidden="true">
              <path
                fill="currentColor"
                d="M21.8 12.2c0-.7-.1-1.4-.2-2H12v3.8h5.5c-.2 1.2-1 2.3-2 3v2.5h3.2c1.9-1.7 3.1-4.3 3.1-7.3z"
              />
              <path
                fill="currentColor"
                d="M12 22c2.8 0 5.1-.9 6.8-2.5l-3.2-2.5c-.9.6-2.1 1-3.6 1-2.8 0-5.1-1.9-5.9-4.4H2.8v2.6C4.5 19.6 8 22 12 22z"
              />
              <path
                fill="currentColor"
                d="M6.1 13.6c-.2-.6-.3-1.1-.3-1.6s.1-1 .3-1.6V7.8H2.8C2.1 9.1 1.7 10.5 1.7 12s.4 2.9 1.1 4.2l3.3-2.6z"
              />
              <path
                fill="currentColor"
                d="M12 5.9c1.5 0 2.9.5 3.9 1.5l2.9-2.9C17.1 2.9 14.8 2 12 2 8 2 4.5 4.4 2.8 7.8l3.3 2.6C6.9 7.8 9.2 5.9 12 5.9z"
              />
            </svg>
            <span>{signingIn ? 'Signing in...' : 'Continue with Google'}</span>
          </button>

          <div className="mt-7 grid grid-cols-3 gap-3 border-t border-white/10 pt-5 text-center text-[11px] text-[#8fa49c]">
            <div>
              <Zap className="mx-auto mb-1 h-4 w-4 text-[#00f2ad]" />
              <span>Quick Hire Only</span>
            </div>
            <div>
              <ShieldCheck className="mx-auto mb-1 h-4 w-4 text-[#00f2ad]" />
              <span>Owner Verified</span>
            </div>
            <div>
              <span className="mx-auto mb-1 block font-mono text-xs font-semibold text-[#00f2ad]">1-10 km</span>
              <span>Local Radius</span>
            </div>
          </div>

          <p className="mt-6 text-center text-[11px] leading-relaxed text-[#6f857c]">
            You will add your business phone number and salon location in the next step. SMS OTP login requires enabling Phone Auth in Firebase Console.
          </p>
        </div>
      </main>
    </div>
  );
}

import { useRef, useState, type FormEvent, type KeyboardEvent } from 'react';
import { Navigate, useNavigate } from 'react-router-dom';
import { ArrowLeft, Lock, Phone, ShieldCheck, Smartphone } from 'lucide-react';
import { getOnboardingRouteForStep, useAuth } from '../context/AuthContext';
import { authService, isFreeTierDirectMode } from '../services/api';
import { sanitizeIndianPhoneDigits } from '../utils/matching';
import { Button } from '../components/ui/Button';

function GoogleMark() {
  return (
    <svg className="h-4 w-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
      <path
        fill="#041510"
        d="M21.35 11.1H12v2.98h5.37c-.23 1.5-1.74 4.4-5.37 4.4-3.23 0-5.86-2.67-5.86-5.98s2.63-5.98 5.86-5.98c1.84 0 3.07.78 3.77 1.46l2.57-2.48C16.69 3.96 14.56 3 12 3 7.03 3 3 7.03 3 12s4.03 9 9 9c5.2 0 8.64-3.65 8.64-8.8 0-.59-.06-1.04-.29-1.1Z"
      />
    </svg>
  );
}

export function LoginPage() {
  const { ready, session, worker, signInWithGoogle, signInWithOtp, showToast } = useAuth();
  const navigate = useNavigate();
  const freeTierMode = isFreeTierDirectMode();

  const [step, setStep] = useState<'phone' | 'otp'>('phone');
  const [phoneDigits, setPhoneDigits] = useState('');
  const [otp, setOtp] = useState<string[]>(['', '', '', '', '', '']);
  const [googleLoading, setGoogleLoading] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [maskedPhone, setMaskedPhone] = useState('');

  const inputRefs = useRef<(HTMLInputElement | null)[]>([]);

  if (ready && session && worker) {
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

  const handleGoogleSignIn = async () => {
    setError(null);
    setGoogleLoading(true);
    try {
      const authenticated = await signInWithGoogle();
      showToast('Signed in with Google.', 'success');
      if (authenticated.onboardingCompleted) {
        navigate('/worker/home', { replace: true });
      } else {
        navigate(getOnboardingRouteForStep(authenticated.onboardingStep), {
          replace: true,
        });
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not complete Google sign-in.');
    } finally {
      setGoogleLoading(false);
    }
  };

  const handleSendCode = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const res = await authService.requestOtp(phoneDigits);
      setMaskedPhone(res.maskedPhone);
      setStep('otp');
      setOtp(['', '', '', '', '', '']);
      showToast(`Verification code sent to ${res.maskedPhone}`, 'success');
      window.setTimeout(() => inputRefs.current[0]?.focus(), 80);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not send code.');
    } finally {
      setLoading(false);
    }
  };

  const handleOtpChange = (index: number, value: string) => {
    const digit = value.replace(/\D/g, '').slice(-1);
    const next = [...otp];
    next[index] = digit;
    setOtp(next);
    setError(null);
    if (digit && index < 5) {
      inputRefs.current[index + 1]?.focus();
    }
  };

  const handleOtpKeyDown = (index: number, e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Backspace' && !otp[index] && index > 0) {
      inputRefs.current[index - 1]?.focus();
    }
  };

  const handleVerify = async (e: FormEvent) => {
    e.preventDefault();
    const code = otp.join('');
    if (code.length !== 6) {
      setError('Enter the full 6-digit verification code.');
      return;
    }
    setError(null);
    setLoading(true);
    try {
      const authenticated = await signInWithOtp(phoneDigits, code);
      showToast('Signed in successfully.', 'success');
      if (authenticated.onboardingCompleted) {
        navigate('/worker/home', { replace: true });
      } else {
        navigate(getOnboardingRouteForStep(authenticated.onboardingStep), {
          replace: true,
        });
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Verification failed.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen app-ambient-bg flex flex-col px-5 py-6 text-[#f2f5f3]">
      {/* Top navigation */}
      <div className="flex items-center justify-between max-w-5xl w-full mx-auto">
        <button
          type="button"
          onClick={() => (step === 'otp' ? setStep('phone') : navigate(-1))}
          className="inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.14em] text-[#98a39e] hover:text-white transition-colors min-h-[40px]"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Back
        </button>
        <span className="text-xs font-semibold uppercase tracking-[0.16em] text-[#00e09e]">
          Style Expert
        </span>
      </div>

      <div className="flex flex-1 items-center justify-center py-10">
        <div className="w-full max-w-[390px]">
          {freeTierMode ? (
            <div className="space-y-6 text-center">
              <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl border border-[#00e09e]/35 bg-[#0a1712] text-[#00e09e]">
                <ShieldCheck className="h-5 w-5" />
              </div>

              <div className="space-y-2">
                <h1 className="text-3xl font-extrabold tracking-tight text-white">
                  Sign in to Style Expert
                </h1>
                <p className="text-sm text-[#8f9a94] leading-relaxed">
                  Use your Google account to create your worker profile, match with nearby salons, and manage your availability.
                </p>
              </div>

              <div className="space-y-3">
                <Button
                  type="button"
                  fullWidth
                  size="lg"
                  loading={googleLoading}
                  onClick={handleGoogleSignIn}
                  className="uppercase tracking-[0.06em]"
                >
                  <GoogleMark />
                  Continue with Google
                </Button>

                {error && (
                  <p role="alert" className="text-xs text-red-400 text-left leading-relaxed">
                    {error}
                  </p>
                )}
              </div>

              <div className="rounded-xl border border-white/8 bg-[#0e1311] p-4 text-left space-y-2">
                <div className="flex items-center gap-2 text-[11px] font-bold uppercase tracking-[0.12em] text-[#8f9a94]">
                  <Smartphone className="h-3.5 w-3.5 text-[#00e09e]" />
                  Mobile OTP (Requires Blaze Plan)
                </div>
                <p className="text-xs text-[#7c8782] leading-relaxed">
                  SMS verification activates when the project upgrades from the $0 Starter Tier to Blaze. Your data stays in the same account database.
                </p>
              </div>
            </div>
          ) : step === 'phone' ? (
            <form onSubmit={handleSendCode} className="space-y-6 text-center">
              <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl border border-[#00e09e]/35 bg-[#0a1712] text-[#00e09e]">
                <Smartphone className="h-5 w-5" />
              </div>

              <div className="space-y-2">
                <h1 className="text-3xl font-extrabold tracking-tight text-white">
                  Enter your number
                </h1>
                <p className="text-sm text-[#8f9a94] leading-relaxed">
                  We&apos;ll send you a secure verification code to get you started.
                </p>
              </div>

              <div className="text-left space-y-2">
                <div className="flex h-12 items-center rounded-xl border border-white/12 bg-[#111614] px-3.5 focus-within:border-[#00e09e] transition-colors">
                  <Phone className="h-4 w-4 text-[#7c8782] mr-2.5 shrink-0" />
                  <span className="text-sm font-semibold text-white pr-3 mr-3 border-r border-white/12">
                    +91
                  </span>
                  <input
                    type="tel"
                    inputMode="numeric"
                    autoComplete="tel-national"
                    placeholder="Phone number"
                    value={phoneDigits}
                    onChange={(e) => {
                      setPhoneDigits(sanitizeIndianPhoneDigits(e.target.value));
                      setError(null);
                    }}
                    className="w-full bg-transparent text-sm font-medium text-white placeholder-[#6b7670] focus:outline-none tabular-nums"
                  />
                </div>
                {error && (
                  <p role="alert" className="text-xs text-red-400">
                    {error}
                  </p>
                )}
              </div>

              <Button
                type="submit"
                fullWidth
                size="lg"
                loading={loading}
                disabled={phoneDigits.length !== 10}
                className="uppercase tracking-[0.08em]"
              >
                Send Code
              </Button>

              <div className="pt-2 border-t border-white/8">
                <Button
                  type="button"
                  fullWidth
                  variant="secondary"
                  loading={googleLoading}
                  onClick={handleGoogleSignIn}
                >
                  Continue with Google
                </Button>
              </div>
            </form>
          ) : (
            <form onSubmit={handleVerify} className="space-y-6 text-center">
              <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl border border-[#00e09e]/35 bg-[#0a1712] text-[#00e09e]">
                <Lock className="h-5 w-5" />
              </div>

              <div className="space-y-2">
                <h1 className="text-3xl font-extrabold tracking-tight text-white">
                  Verify identity
                </h1>
                <p className="text-sm text-[#8f9a94]">
                  Enter the 6-digit code sent to{' '}
                  <span className="font-semibold text-white tabular-nums">{maskedPhone}</span>
                </p>
              </div>

              <div className="space-y-3">
                <div className="grid grid-cols-6 gap-2.5">
                  {otp.map((digit, index) => (
                    <input
                      key={index}
                      ref={(el) => {
                        inputRefs.current[index] = el;
                      }}
                      type="text"
                      inputMode="numeric"
                      maxLength={1}
                      aria-label={`OTP digit ${index + 1}`}
                      value={digit}
                      onChange={(e) => handleOtpChange(index, e.target.value)}
                      onKeyDown={(e) => handleOtpKeyDown(index, e)}
                      className="h-12 w-full rounded-xl border border-white/12 bg-[#121714] text-center font-mono text-lg font-bold text-white focus:border-[#00e09e] focus:outline-none tabular-nums"
                    />
                  ))}
                </div>
                {error && (
                  <p role="alert" className="text-xs text-red-400">
                    {error}
                  </p>
                )}
              </div>

              <Button
                type="submit"
                fullWidth
                size="lg"
                loading={loading}
                className="uppercase tracking-[0.08em]"
              >
                Verify &amp; Continue
              </Button>

              <button
                type="button"
                disabled={loading}
                onClick={async () => {
                  setError(null);
                  setLoading(true);
                  try {
                    const res = await authService.requestOtp(phoneDigits);
                    setOtp(['', '', '', '', '', '']);
                    showToast(`Code resent to ${res.maskedPhone}`, 'info');
                    window.setTimeout(() => inputRefs.current[0]?.focus(), 80);
                  } catch (err) {
                    const message =
                      err instanceof Error ? err.message : 'Unable to resend code right now.';
                    setError(message);
                    showToast(message, 'error');
                  } finally {
                    setLoading(false);
                  }
                }}
                className="text-xs font-semibold text-[#00e09e] hover:underline disabled:opacity-50"
              >
                Resend code
              </button>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}

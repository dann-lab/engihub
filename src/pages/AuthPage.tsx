import React, { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { AnimatePresence, motion } from 'framer-motion';
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  ExternalLink,
  KeyRound,
  Mail,
  ShieldCheck,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { StructuredAppError, mapAuthStepError } from '../lib/firestoreErrors';
import { NigineLogo } from '../components/ui/NigineLogo';
import { sanitizeReturnPath } from '../components/auth/RouteGuards';

type AuthView = 'signin' | 'signup' | 'forgot';

const RESET_COOLDOWN_SECONDS = 60;

function getInitialAuthView(pathname: string, refParam: string): AuthView {
  if (pathname === '/forgot-password') return 'forgot';
  if (pathname === '/signup' || refParam) return 'signup';
  return 'signin';
}

export function AuthPage() {
  const location = useLocation();
  const [params] = useSearchParams();
  const refParam = params.get('ref')?.trim().toLowerCase() || '';
  const fromParam = params.get('from');
  const safeFrom = sanitizeReturnPath(fromParam);

  const navigate = useNavigate();
  const { toast } = useToast();
  const {
    authStatus,
    firebaseUser,
    profile,
    needsOnboarding,
    sessionMessage,
    clearSessionMessage,
    signInWithEmail,
    signUpWithEmail,
    signInWithGoogle,
    resetPassword,
  } = useAuth();

  const [mode, setMode] = useState<AuthView>(() =>
    getInitialAuthView(location.pathname, refParam)
  );
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [authError, setAuthError] = useState<StructuredAppError | null>(null);

  // Forgot password state
  const [resetEmail, setResetEmail] = useState('');
  const [resetMessage, setResetMessage] = useState('');
  const [resetError, setResetError] = useState<StructuredAppError | null>(null);
  const [cooldown, setCooldown] = useState(0);

  useEffect(() => {
    setMode(getInitialAuthView(location.pathname, refParam));
  }, [location.pathname, refParam]);

  useEffect(() => {
    if (refParam) {
      window.sessionStorage.setItem('nigine_ref', refParam);
    }
  }, [refParam]);

  useEffect(() => {
    if (authStatus !== 'signedIn' || !firebaseUser) return;
    if (profile) {
      navigate(safeFrom, { replace: true });
    } else if (needsOnboarding) {
      const target =
        safeFrom && safeFrom !== '/community'
          ? `/onboarding?from=${encodeURIComponent(safeFrom)}`
          : '/onboarding';
      navigate(target, { replace: true });
    }
  }, [authStatus, firebaseUser, profile, needsOnboarding, navigate, safeFrom]);

  useEffect(() => {
    if (cooldown <= 0) return;
    const timer = window.setInterval(() => {
      setCooldown((prev) => (prev <= 1 ? 0 : prev - 1));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [cooldown]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    clearSessionMessage();

    if (!email.trim() || !password) {
      setAuthError({
        step: 'authentication',
        code: 'validation/missing-fields',
        rawMessage: 'Email or password empty',
        friendlyMessage: 'Enter your email and password.',
        isUnknown: false,
      });
      return;
    }
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      setAuthError({
        step: 'authentication',
        code: 'auth/network-request-failed',
        rawMessage: 'Browser offline',
        friendlyMessage: 'Check your internet connection and try again.',
        isUnknown: false,
      });
      return;
    }

    setBusy(true);
    try {
      if (mode === 'signup') {
        await signUpWithEmail(email, password);
        toast('Account created! Complete your engineering profile next.', 'success');
      } else {
        await signInWithEmail(email, password);
        toast('Signed in to NIGINE.', 'success');
      }
    } catch (err: unknown) {
      setAuthError(mapAuthStepError('authentication', err));
    } finally {
      setBusy(false);
    }
  };

  const handleGoogle = async () => {
    setAuthError(null);
    clearSessionMessage();
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      setAuthError({
        step: 'google-signin',
        code: 'auth/network-request-failed',
        rawMessage: 'Browser offline',
        friendlyMessage: 'Check your internet connection and try again.',
        isUnknown: false,
      });
      return;
    }

    setBusy(true);
    try {
      await signInWithGoogle();
      toast('Signed in with Google.', 'success');
    } catch (err: unknown) {
      setAuthError(mapAuthStepError('google-signin', err));
    } finally {
      setBusy(false);
    }
  };

  const handleForgotSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setResetError(null);
    setResetMessage('');

    const trimmed = resetEmail.trim();
    if (!trimmed || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed)) {
      setResetError({
        step: 'password-reset',
        code: 'auth/invalid-email',
        rawMessage: 'Invalid email syntax',
        friendlyMessage: 'Enter a valid email address.',
        isUnknown: false,
      });
      return;
    }
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      setResetError({
        step: 'password-reset',
        code: 'auth/network-request-failed',
        rawMessage: 'Browser offline',
        friendlyMessage: 'You appear to be offline. Check your internet and try again.',
        isUnknown: false,
      });
      return;
    }
    if (cooldown > 0) return;

    setBusy(true);
    try {
      await resetPassword(trimmed);
      setResetMessage("If that email has an account, we've sent a reset link.");
      setCooldown(RESET_COOLDOWN_SECONDS);
    } catch (err: unknown) {
      const code = (err as { code?: string })?.code;
      if (code === 'auth/user-not-found') {
        setResetMessage("If that email has an account, we've sent a reset link.");
        setCooldown(RESET_COOLDOWN_SECONDS);
      } else {
        setResetError(mapAuthStepError('password-reset', err));
      }
    } finally {
      setBusy(false);
    }
  };

  const currentUrl = typeof window !== 'undefined' ? window.location.href : '/login';

  return (
    <div className="min-h-[78vh] flex items-center justify-center px-4 py-12 blueprint-grid">
      <div className="max-w-md w-full rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#151B23] p-6 sm:p-8 space-y-6">
        {sessionMessage && (
          <div
            role="status"
            className="rounded-lg border border-amber-500/35 bg-amber-500/10 px-3.5 py-2.5 text-xs text-amber-800 dark:text-amber-200 flex items-start gap-2"
          >
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{sessionMessage}</span>
          </div>
        )}

        <AnimatePresence mode="wait">
          {mode === 'forgot' ? (
            <motion.div
              key="forgot"
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -8 }}
              transition={{ duration: 0.18 }}
              className="space-y-5"
            >
              <div className="space-y-2">
                <NigineLogo />
                <div className="pt-2 flex items-center gap-2 text-[#E85D04]">
                  <KeyRound className="w-5 h-5" />
                  <span className="font-mono text-xs uppercase tracking-[0.16em]">
                    Password Reset
                  </span>
                </div>
                <h1 className="font-display font-extrabold text-2xl text-slate-950 dark:text-white">
                  Reset your password
                </h1>
                <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
                  Enter the email address linked to your NIGINE account and we&apos;ll send a password reset link.
                </p>
              </div>

              <form onSubmit={handleForgotSubmit} className="space-y-4">
                {resetError && (
                  <div
                    role="alert"
                    className="rounded-lg bg-rose-500/10 border border-rose-500/30 px-3.5 py-2.5 text-xs text-rose-600 dark:text-rose-400 space-y-1"
                  >
                    <p>{resetError.friendlyMessage}</p>
                    {resetError.isUnknown && (
                      <p className="font-mono text-[10px] opacity-80">Code: {resetError.code}</p>
                    )}
                  </div>
                )}

                {resetMessage && (
                  <div
                    role="status"
                    className="rounded-lg bg-emerald-500/10 border border-emerald-500/30 px-3.5 py-3 text-xs text-emerald-700 dark:text-emerald-300 flex items-start gap-2.5"
                  >
                    <Mail className="w-4 h-4 shrink-0 mt-0.5" />
                    <div className="space-y-1">
                      <p className="font-semibold">{resetMessage}</p>
                      <p className="opacity-85">
                        Check your inbox and spam folder. Links expire after a short window.
                      </p>
                    </div>
                  </div>
                )}

                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                  Email Address
                  <input
                    type="email"
                    required
                    autoComplete="email"
                    value={resetEmail}
                    onChange={(e) => setResetEmail(e.target.value)}
                    placeholder="name@unilag.edu.ng or personal email"
                    className="mt-1.5 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent px-3.5 py-2.5 text-sm"
                  />
                </label>

                <button
                  type="submit"
                  disabled={busy || cooldown > 0}
                  className="w-full rounded-lg bg-[#E85D04] px-4 py-3 text-sm font-semibold text-white hover:bg-[#d15203] disabled:opacity-50 transition-colors"
                >
                  {busy
                    ? 'Sending reset link...'
                    : cooldown > 0
                      ? `Resend available in ${cooldown}s`
                      : resetMessage
                        ? 'Resend reset link'
                        : 'Send reset link'}
                </button>
              </form>

              <button
                type="button"
                onClick={() => {
                  setMode('signin');
                  setAuthError(null);
                  setResetError(null);
                  if (location.pathname === '/forgot-password') {
                    navigate('/login', { replace: true });
                  }
                }}
                className="w-full inline-flex items-center justify-center gap-1.5 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:text-[#E85D04] transition-colors pt-1"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                Back to login
              </button>
            </motion.div>
          ) : (
            <motion.div
              key="auth-main"
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -8 }}
              transition={{ duration: 0.18 }}
              className="space-y-6"
            >
              <div className="space-y-2">
                <NigineLogo />
                <h1 className="font-display font-extrabold text-2xl sm:text-3xl text-slate-950 dark:text-white pt-2">
                  {mode === 'signup' ? 'Join Nigerian engineering peers' : 'Welcome back to NIGINE'}
                </h1>
                <p className="text-sm text-slate-600 dark:text-slate-400">
                  Exclusively for engineering students and graduates from Nigerian universities and polytechnics.
                </p>
              </div>

              {(refParam || window.sessionStorage.getItem('nigine_ref')) && (
                <div className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-3.5 py-2.5 text-xs text-emerald-700 dark:text-emerald-300 flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                  <span>
                    Invited by <strong>@{refParam || window.sessionStorage.getItem('nigine_ref')}</strong>
                  </span>
                </div>
              )}

              <div className="grid grid-cols-2 rounded-lg bg-slate-100 dark:bg-[#0D1117] p-1 text-xs font-semibold">
                <button
                  type="button"
                  onClick={() => {
                    setMode('signin');
                    setAuthError(null);
                  }}
                  className={`py-2 rounded-md transition-colors ${
                    mode === 'signin'
                      ? 'bg-white dark:bg-[#151B23] text-slate-950 dark:text-white shadow-xs'
                      : 'text-slate-500'
                  }`}
                >
                  Sign In
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMode('signup');
                    setAuthError(null);
                  }}
                  className={`py-2 rounded-md transition-colors ${
                    mode === 'signup'
                      ? 'bg-white dark:bg-[#151B23] text-slate-950 dark:text-white shadow-xs'
                      : 'text-slate-500'
                  }`}
                >
                  Create Account
                </button>
              </div>

              <button
                type="button"
                disabled={busy}
                onClick={() => void handleGoogle()}
                className="w-full inline-flex items-center justify-center gap-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0D1117] px-4 py-2.5 text-sm font-semibold text-slate-900 dark:text-white hover:border-[#E85D04] transition-colors disabled:opacity-50"
              >
                <svg className="w-4 h-4" viewBox="0 0 24 24" aria-hidden="true">
                  <path
                    fill="#4285F4"
                    d="M23.7 12.3c0-.8-.1-1.6-.2-2.4H12v4.6h6.6c-.3 1.5-1.1 2.8-2.4 3.6v3h3.9c2.3-2.1 3.6-5.2 3.6-8.8z"
                  />
                  <path
                    fill="#34A853"
                    d="M12 24c3.2 0 6-1.1 8-2.9l-3.9-3c-1.1.7-2.5 1.2-4.1 1.2-3.2 0-5.9-2.1-6.8-5H1.2v3.1C3.2 21.3 7.3 24 12 24z"
                  />
                  <path
                    fill="#FBBC05"
                    d="M5.2 14.3c-.2-.7-.4-1.5-.4-2.3s.1-1.6.4-2.3V6.6H1.2C.4 8.2 0 10.1 0 12s.4 3.8 1.2 5.4l4-3.1z"
                  />
                  <path
                    fill="#EA4335"
                    d="M12 4.8c1.8 0 3.3.6 4.6 1.8l3.4-3.4C17.9 1.2 15.2 0 12 0 7.3 0 3.2 2.7 1.2 6.6l4 3.1c.9-2.9 3.6-4.9 6.8-4.9z"
                  />
                </svg>
                Continue with Google
              </button>

              <div className="relative flex items-center justify-center text-xs text-slate-400">
                <span className="w-full border-t border-slate-200 dark:border-slate-800" />
                <span className="bg-white dark:bg-[#151B23] px-3 whitespace-nowrap">or with email</span>
                <span className="w-full border-t border-slate-200 dark:border-slate-800" />
              </div>

              <form onSubmit={handleSubmit} className="space-y-4">
                {authError && (
                  <div
                    role="alert"
                    className="rounded-lg bg-rose-500/10 border border-rose-500/30 px-3.5 py-2.5 text-xs text-rose-600 dark:text-rose-400 space-y-2"
                  >
                    <p>{authError.friendlyMessage}</p>
                    {authError.isUnknown && (
                      <p className="font-mono text-[10px] opacity-80">Code: {authError.code}</p>
                    )}
                    {authError.needsNewTab && (
                      <a
                        href={currentUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 rounded-md bg-rose-600 text-white px-3 py-1.5 text-[11px] font-semibold hover:bg-rose-700 transition-colors"
                      >
                        <ExternalLink className="w-3.5 h-3.5" />
                        Open app in a new tab
                      </a>
                    )}
                  </div>
                )}

                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                  Email Address
                  <input
                    type="email"
                    required
                    autoComplete="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="name@unilag.edu.ng or personal email"
                    className="mt-1.5 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent px-3.5 py-2.5 text-sm"
                  />
                </label>

                <div className="space-y-1.5">
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Password
                    <input
                      type="password"
                      required
                      minLength={6}
                      autoComplete={mode === 'signup' ? 'new-password' : 'current-password'}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="At least 6 characters"
                      className="mt-1.5 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent px-3.5 py-2.5 text-sm"
                    />
                  </label>
                  {mode === 'signin' && (
                    <div className="flex justify-end">
                      <button
                        type="button"
                        onClick={() => {
                          setResetEmail(email);
                          setResetError(null);
                          setResetMessage('');
                          setMode('forgot');
                        }}
                        className="text-xs font-semibold text-[#E85D04] hover:underline"
                      >
                        Forgot password?
                      </button>
                    </div>
                  )}
                </div>

                <button
                  type="submit"
                  disabled={busy}
                  className="w-full rounded-lg bg-[#E85D04] px-4 py-3 text-sm font-semibold text-white hover:bg-[#d15203] disabled:opacity-50 transition-colors"
                >
                  {busy ? 'Please wait...' : mode === 'signup' ? 'Create Account' : 'Sign In'}
                </button>
              </form>

              <div className="flex items-start gap-2 text-xs text-slate-500 pt-2">
                <ShieldCheck className="w-4 h-4 text-emerald-500 shrink-0 mt-0.5" />
                <span>
                  Your study notes, CBT scores, and SIWES tracker stay private to your account. You can also explore{' '}
                  <Link to="/resources" className="text-[#E85D04] hover:underline">
                    calculators &amp; resources
                  </Link>{' '}
                  without signing in.
                </span>
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        <div className="pt-3 border-t border-slate-200/80 dark:border-slate-800/80 text-center text-[11px] text-slate-500 dark:text-slate-400">
          Built by{' '}
          <a
            href="https://dannisflow.netlify.app"
            target="_blank"
            rel="noopener noreferrer"
            className="font-semibold text-slate-700 dark:text-slate-200 hover:text-[#E85D04] underline underline-offset-2"
          >
            Dannistec
          </a>
        </div>
      </div>
    </div>
  );
}

import React, { useEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { AnimatePresence, motion } from 'framer-motion';
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  ExternalLink,
  KeyRound,
  LogOut,
  Mail,
  RefreshCw,
  ShieldCheck,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { StructuredAppError, mapAuthStepError } from '../lib/firestoreErrors';
import { NigineLogo } from '../components/ui/NigineLogo';
import { sanitizeReturnPath } from '../components/auth/RouteGuards';

type AuthView = 'signin' | 'signup' | 'forgot' | 'verify-sent';

const COOLDOWN_SECONDS = 60;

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
    profileHydrated,
    needsOnboarding,
    isEmailVerified,
    sessionMessage,
    clearSessionMessage,
    signInWithEmail,
    signUpWithEmail,
    signInWithGoogle,
    resetPassword,
    resendVerificationEmail,
    refreshVerificationStatus,
    logout,
  } = useAuth();

  const [mode, setMode] = useState<AuthView>(() =>
    getInitialAuthView(location.pathname, refParam)
  );
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [authError, setAuthError] = useState<StructuredAppError | null>(null);
  const [netProbe, setNetProbe] = useState<string>('');
  const [probingNet, setProbingNet] = useState(false);

  // Forgot password state
  const [resetEmail, setResetEmail] = useState('');
  const [resetMessage, setResetMessage] = useState('');
  const [resetError, setResetError] = useState<StructuredAppError | null>(null);
  const [cooldown, setCooldown] = useState(0);

  // Post-signup email verification screen state
  const [verifySentEmail, setVerifySentEmail] = useState('');
  const [verifyResendError, setVerifyResendError] = useState('');
  const [verifyCooldown, setVerifyCooldown] = useState(0);
  const [checkingVerify, setCheckingVerify] = useState(false);

  // Track whether the user actively signed in on this screen vs already having an incomplete session
  const justSignedInRef = useRef(false);

  useEffect(() => {
    setMode((prev) => {
      if (prev === 'verify-sent') return prev;
      return getInitialAuthView(location.pathname, refParam);
    });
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
      return;
    }
    // Only auto-forward to /onboarding if the user just signed in/verified right here;
    // an already-signed-in incomplete user visiting /login sees the account switch prompt instead.
    if (needsOnboarding && justSignedInRef.current && mode !== 'verify-sent') {
      const target =
        safeFrom && safeFrom !== '/community'
          ? `/onboarding?from=${encodeURIComponent(safeFrom)}`
          : '/onboarding';
      navigate(target, { replace: true });
    }
  }, [authStatus, firebaseUser, profile, needsOnboarding, navigate, safeFrom, mode]);

  useEffect(() => {
    if (cooldown <= 0) return;
    const timer = window.setInterval(() => {
      setCooldown((prev) => (prev <= 1 ? 0 : prev - 1));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [cooldown]);

  useEffect(() => {
    if (verifyCooldown <= 0) return;
    const timer = window.setInterval(() => {
      setVerifyCooldown((prev) => (prev <= 1 ? 0 : prev - 1));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [verifyCooldown]);

  const runConnectivityCheck = async () => {
    setProbingNet(true);
    setNetProbe('');
    try {
      const appOk = await fetch('/api/health?ping=1', { cache: 'no-store' })
        .then((r) => r.ok)
        .catch(() => false);
      const googleOk = await fetch('https://identitytoolkit.googleapis.com/', {
        mode: 'no-cors',
        cache: 'no-store',
      })
        .then(() => true)
        .catch(() => false);
      if (appOk && !googleOk) {
        setNetProbe(
          'Your browser can reach NIGINE, but something on your device or network (ad-blocker, VPN, firewall, or DNS) is blocking identitytoolkit.googleapis.com.'
        );
      } else if (!appOk && !googleOk) {
        setNetProbe('Both NIGINE and Google Auth are unreachable — check your internet connection.');
      } else {
        setNetProbe('Both NIGINE and Google Auth responded. Try signing in again now.');
      }
    } finally {
      setProbingNet(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    setNetProbe('');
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

    setBusy(true);
    try {
      if (mode === 'signup') {
        const res = await signUpWithEmail(email, password);
        setVerifySentEmail(email.trim());
        setVerifyResendError(res.verificationError || '');
        setVerifyCooldown(res.verificationSent ? COOLDOWN_SECONDS : 0);
        setMode('verify-sent');
        toast(
          res.verificationSent
            ? 'Account created! Check your email for the verification link.'
            : 'Account created! Use Resend below if your verification email did not send.',
          res.verificationSent ? 'success' : 'info'
        );
      } else {
        justSignedInRef.current = true;
        await signInWithEmail(email, password);
        toast('Signed in to NIGINE.', 'success');
      }
    } catch (err: unknown) {
      justSignedInRef.current = false;
      setAuthError(mapAuthStepError('authentication', err));
    } finally {
      setBusy(false);
    }
  };

  const handleGoogle = async () => {
    setAuthError(null);
    clearSessionMessage();

    setBusy(true);
    try {
      justSignedInRef.current = true;
      await signInWithGoogle();
      toast('Signed in with Google.', 'success');
    } catch (err: unknown) {
      justSignedInRef.current = false;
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
    if (cooldown > 0) return;

    setBusy(true);
    try {
      await resetPassword(trimmed);
      setResetMessage("If that email has an account, we've sent a reset link.");
      setCooldown(COOLDOWN_SECONDS);
    } catch (err: unknown) {
      const code = (err as { code?: string })?.code;
      if (code === 'auth/user-not-found') {
        setResetMessage("If that email has an account, we've sent a reset link.");
        setCooldown(COOLDOWN_SECONDS);
      } else {
        setResetError(mapAuthStepError('password-reset', err));
      }
    } finally {
      setBusy(false);
    }
  };

  const handleResendAfterSignup = async () => {
    if (busy || verifyCooldown > 0) return;
    setVerifyResendError('');
    setBusy(true);
    try {
      await resendVerificationEmail();
      setVerifyCooldown(COOLDOWN_SECONDS);
      toast('Verification email sent!', 'success');
    } catch (err: unknown) {
      const mapped = mapAuthStepError('email-verification', err);
      setVerifyResendError(mapped.friendlyMessage);
    } finally {
      setBusy(false);
    }
  };

  const handleVerifiedContinue = async () => {
    setVerifyResendError('');
    setCheckingVerify(true);
    try {
      const ok = await refreshVerificationStatus();
      if (ok) {
        toast('Email verified! Complete your engineering profile next.', 'success');
        justSignedInRef.current = true;
        navigate('/onboarding', { replace: true });
      } else {
        setVerifyResendError(
          'Your email is not verified yet. Click the link in your inbox, or continue to profile setup and verify later.'
        );
      }
    } catch (err: unknown) {
      const mapped = mapAuthStepError('email-verification', err);
      setVerifyResendError(mapped.friendlyMessage);
    } finally {
      setCheckingVerify(false);
    }
  };

  const currentUrl = typeof window !== 'undefined' ? window.location.href : '/login';
  const showIncompleteAccountPrompt = Boolean(
    mode !== 'verify-sent' &&
      authStatus === 'signedIn' &&
      firebaseUser &&
      profileHydrated &&
      !profile &&
      !justSignedInRef.current
  );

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

        {showIncompleteAccountPrompt ? (
          <div className="space-y-5">
            <NigineLogo />
            <div className="space-y-2 pt-2">
              <p className="font-mono text-xs uppercase tracking-[0.16em] text-[#E85D04]">
                Active Session Detected
              </p>
              <h1 className="font-display font-extrabold text-2xl text-slate-950 dark:text-white">
                Finish setting up or switch accounts
              </h1>
              <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
                You&apos;re signed in as{' '}
                <strong className="text-slate-950 dark:text-white break-all">
                  {firebaseUser?.email || 'this account'}
                </strong>
                . Continue setting up your profile, or log out to use another account.
              </p>
            </div>

            {!isEmailVerified && (
              <div className="rounded-lg border border-amber-500/30 bg-amber-500/10 px-3.5 py-2.5 text-xs text-amber-800 dark:text-amber-200 flex items-center justify-between gap-2">
                <span>Email not yet verified.</span>
                <Link to="/verify-email" className="font-semibold text-[#E85D04] hover:underline shrink-0">
                  Verify email
                </Link>
              </div>
            )}

            <div className="space-y-2.5">
              <button
                type="button"
                onClick={() => navigate('/onboarding', { replace: true })}
                className="w-full rounded-lg bg-[#E85D04] px-4 py-3 text-sm font-semibold text-white hover:bg-[#d15203] transition-colors"
              >
                Continue setting up profile
              </button>
              <button
                type="button"
                onClick={() => void logout({ redirectTo: '/login' })}
                className="w-full inline-flex items-center justify-center gap-2 rounded-lg border border-slate-300 dark:border-slate-700 px-4 py-2.5 text-xs font-semibold text-slate-800 dark:text-slate-200 hover:border-rose-500 hover:text-rose-600 dark:hover:text-rose-400 transition-colors"
              >
                <LogOut className="w-4 h-4" /> Log out to use another account
              </button>
            </div>
          </div>
        ) : (
          <AnimatePresence mode="wait">
            {mode === 'verify-sent' ? (
              <motion.div
                key="verify-sent"
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -8 }}
                transition={{ duration: 0.18 }}
                className="space-y-5"
              >
                <div className="space-y-2">
                  <NigineLogo />
                  <div className="pt-2 flex items-center gap-2 text-[#E85D04]">
                    <Mail className="w-5 h-5" />
                    <span className="font-mono text-xs uppercase tracking-[0.16em]">
                      Check your email
                    </span>
                  </div>
                  <h1 className="font-display font-extrabold text-2xl text-slate-950 dark:text-white">
                    Verify your email address
                  </h1>
                  <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
                    We sent a verification link to{' '}
                    <strong className="text-slate-950 dark:text-white break-all">
                      {verifySentEmail || firebaseUser?.email}
                    </strong>
                    . Open your inbox (and spam folder) and click the link to verify your account.
                  </p>
                </div>

                {verifyResendError && (
                  <div
                    role="alert"
                    className="rounded-lg bg-rose-500/10 border border-rose-500/30 px-3.5 py-2.5 text-xs text-rose-600 dark:text-rose-400"
                  >
                    {verifyResendError}
                  </div>
                )}

                <div className="space-y-2.5">
                  <button
                    type="button"
                    disabled={checkingVerify}
                    onClick={() => void handleVerifiedContinue()}
                    className="w-full inline-flex items-center justify-center gap-2 rounded-lg bg-[#E85D04] px-4 py-3 text-sm font-semibold text-white hover:bg-[#d15203] disabled:opacity-50 transition-colors"
                  >
                    <CheckCircle2 className="w-4 h-4" />
                    {checkingVerify ? 'Checking verification...' : "I've verified, continue"}
                  </button>

                  <button
                    type="button"
                    disabled={busy || verifyCooldown > 0}
                    onClick={() => void handleResendAfterSignup()}
                    className="w-full inline-flex items-center justify-center gap-2 rounded-lg border border-slate-300 dark:border-slate-700 px-4 py-2.5 text-xs font-semibold text-slate-800 dark:text-slate-200 hover:border-[#E85D04] disabled:opacity-50 transition-colors"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${busy ? 'animate-spin' : ''}`} />
                    {busy
                      ? 'Sending...'
                      : verifyCooldown > 0
                        ? `Resend email (${verifyCooldown}s)`
                        : 'Resend email'}
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      justSignedInRef.current = true;
                      navigate('/onboarding', { replace: true });
                    }}
                    className="w-full rounded-lg border border-slate-200 dark:border-slate-800 px-4 py-2.5 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:border-[#E85D04]"
                  >
                    Set up profile now &amp; verify later
                  </button>
                </div>

                <div className="pt-2 border-t border-slate-200 dark:border-slate-800 text-center">
                  <button
                    type="button"
                    onClick={() => {
                      setMode('signup');
                      void logout({ redirectTo: '/signup' });
                    }}
                    className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-500 hover:text-rose-600 dark:hover:text-rose-400"
                  >
                    <LogOut className="w-3.5 h-3.5" /> Change email / Log out
                  </button>
                </div>
              </motion.div>
            ) : mode === 'forgot' ? (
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
                        <p className="font-mono text-[10px] opacity-80 break-all">
                          Code: {authError.code}
                          {authError.rawMessage && authError.rawMessage !== authError.code
                            ? ` · ${authError.rawMessage}`
                            : ''}
                        </p>
                      )}
                      {authError.code === 'auth/network-request-failed' && (
                        <div className="space-y-1.5 pt-0.5">
                          <button
                            type="button"
                            disabled={probingNet}
                            onClick={() => void runConnectivityCheck()}
                            className="inline-flex items-center gap-1.5 rounded-md border border-rose-500/40 px-2.5 py-1 text-[11px] font-semibold hover:bg-rose-500/15 disabled:opacity-50"
                          >
                            <RefreshCw className={`w-3 h-3 ${probingNet ? 'animate-spin' : ''}`} />
                            {probingNet ? 'Checking reachability...' : 'Diagnose connection'}
                          </button>
                          {netProbe && (
                            <p className="text-[11px] leading-relaxed text-rose-700 dark:text-rose-300">
                              {netProbe}
                            </p>
                          )}
                        </div>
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
        )}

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

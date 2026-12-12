import React, { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import {
  AlertTriangle,
  CheckCircle2,
  LogOut,
  Mail,
  RefreshCw,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { mapAuthStepError } from '../lib/firestoreErrors';
import { NigineLogo } from '../components/ui/NigineLogo';

const RESEND_COOLDOWN_SECONDS = 60;

export function VerifyEmailPage() {
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const { toast } = useToast();
  const {
    authStatus,
    firebaseUser,
    profile,
    isEmailVerified,
    resendVerificationEmail,
    refreshVerificationStatus,
    applyVerificationCode,
    logout,
  } = useAuth();

  const oobCode = params.get('oobCode')?.trim() || '';
  const mode = params.get('mode')?.trim() || '';

  const [applying, setApplying] = useState<boolean>(Boolean(oobCode));
  const [verifiedSuccess, setVerifiedSuccess] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [sending, setSending] = useState(false);
  const [checking, setChecking] = useState(false);
  const [cooldown, setCooldown] = useState(0);

  const appliedCodeRef = useRef<string | null>(null);

  useEffect(() => {
    if (cooldown <= 0) return;
    const t = window.setInterval(() => {
      setCooldown((prev) => (prev <= 1 ? 0 : prev - 1));
    }, 1000);
    return () => window.clearInterval(t);
  }, [cooldown]);

  useEffect(() => {
    if (!oobCode || (mode && mode !== 'verifyEmail')) return;
    if (appliedCodeRef.current === oobCode) return;
    appliedCodeRef.current = oobCode;

    let active = true;
    setApplying(true);
    setErrorMsg('');

    applyVerificationCode(oobCode)
      .then((res) => {
        if (!active) return;
        if (res.ok) {
          setVerifiedSuccess(true);
          toast('Email verified! Welcome to NIGINE.', 'success');
        } else {
          setErrorMsg(
            res.error?.friendlyMessage ||
              'This verification link has expired or already been used. Request a new email below.'
          );
        }
      })
      .finally(() => {
        if (active) setApplying(false);
      });

    return () => {
      active = false;
    };
  }, [oobCode, mode, applyVerificationCode, toast]);

  const handleResend = async () => {
    if (sending || cooldown > 0) return;
    setErrorMsg('');
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      setErrorMsg('You appear to be offline. Check your internet and try again.');
      return;
    }
    setSending(true);
    try {
      await resendVerificationEmail();
      setCooldown(RESEND_COOLDOWN_SECONDS);
      toast(`Verification email sent to ${firebaseUser?.email || 'your inbox'}.`, 'success');
    } catch (err: unknown) {
      const mapped = mapAuthStepError('email-verification', err);
      setErrorMsg(mapped.friendlyMessage);
    } finally {
      setSending(false);
    }
  };

  const handleCheckNow = async () => {
    setErrorMsg('');
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      setErrorMsg('You appear to be offline. Check your internet and try again.');
      return;
    }
    setChecking(true);
    try {
      const ok = await refreshVerificationStatus();
      if (ok) {
        setVerifiedSuccess(true);
        toast('Email verified!', 'success');
        navigate(profile ? '/community' : '/onboarding', { replace: true });
      } else {
        setErrorMsg(
          'Not verified yet. Open the verification email in your inbox and click the link, then click again.'
        );
      }
    } catch (err: unknown) {
      const mapped = mapAuthStepError('email-verification', err);
      setErrorMsg(mapped.friendlyMessage);
    } finally {
      setChecking(false);
    }
  };

  const continueDestination = !firebaseUser
    ? '/login'
    : profile
      ? '/community'
      : '/onboarding';

  const continueLabel = !firebaseUser
    ? 'Sign in to continue'
    : profile
      ? 'Enter NIGINE Community'
      : 'Continue profile setup';

  return (
    <div className="min-h-[76vh] flex items-center justify-center px-4 py-12 blueprint-grid">
      <div className="max-w-md w-full rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#151B23] p-6 sm:p-8 space-y-6">
        <NigineLogo />

        {applying ? (
          <div className="py-6 text-center space-y-3">
            <div className="w-8 h-8 rounded-full border-2 border-slate-300 dark:border-slate-700 border-t-[#E85D04] animate-spin mx-auto" />
            <h1 className="font-display font-bold text-xl text-slate-950 dark:text-white">
              Verifying your email...
            </h1>
            <p className="text-sm text-slate-500">
              Confirming your verification link with Firebase.
            </p>
          </div>
        ) : verifiedSuccess || (authStatus === 'signedIn' && isEmailVerified) ? (
          <div className="space-y-5">
            <div className="flex items-center gap-2.5 text-emerald-600 dark:text-emerald-400">
              <CheckCircle2 className="w-6 h-6 shrink-0" />
              <h1 className="font-display font-extrabold text-2xl text-slate-950 dark:text-white">
                Email verified
              </h1>
            </div>
            <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
              {firebaseUser?.email
                ? `${firebaseUser.email} is verified.`
                : 'Your email address has been verified.'}{' '}
              You can now post in community threads, reply, send direct messages, and invite peers.
            </p>
            <button
              type="button"
              onClick={() => navigate(continueDestination, { replace: true })}
              className="w-full rounded-lg bg-[#E85D04] px-4 py-3 text-sm font-semibold text-white hover:bg-[#d15203] transition-colors"
            >
              {continueLabel}
            </button>
          </div>
        ) : authStatus === 'signedIn' && firebaseUser ? (
          <div className="space-y-5">
            <div className="space-y-2">
              <div className="inline-flex items-center gap-2 text-[#E85D04]">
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
                <strong className="text-slate-900 dark:text-white break-all">
                  {firebaseUser.email}
                </strong>
                . Open your inbox (and spam folder) and click the link to unlock posting, messaging,
                and invites.
              </p>
            </div>

            {errorMsg && (
              <div
                role="alert"
                className="rounded-lg bg-rose-500/10 border border-rose-500/30 px-3.5 py-2.5 text-xs text-rose-600 dark:text-rose-400 flex items-start gap-2"
              >
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{errorMsg}</span>
              </div>
            )}

            <div className="space-y-2.5">
              <button
                type="button"
                disabled={checking}
                onClick={() => void handleCheckNow()}
                className="w-full inline-flex items-center justify-center gap-2 rounded-lg bg-[#E85D04] px-4 py-3 text-sm font-semibold text-white hover:bg-[#d15203] disabled:opacity-50 transition-colors"
              >
                <CheckCircle2 className="w-4 h-4" />
                {checking ? 'Checking status...' : "I've verified, continue"}
              </button>

              <button
                type="button"
                disabled={sending || cooldown > 0}
                onClick={() => void handleResend()}
                className="w-full inline-flex items-center justify-center gap-2 rounded-lg border border-slate-300 dark:border-slate-700 px-4 py-2.5 text-xs font-semibold text-slate-800 dark:text-slate-200 hover:border-[#E85D04] disabled:opacity-50 transition-colors"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${sending ? 'animate-spin' : ''}`} />
                {sending
                  ? 'Sending...'
                  : cooldown > 0
                    ? `Resend email (${cooldown}s)`
                    : 'Resend email'}
              </button>

              {!profile && (
                <Link
                  to="/onboarding"
                  className="block w-full text-center rounded-lg border border-slate-200 dark:border-slate-800 px-4 py-2.5 text-xs font-semibold text-slate-700 dark:text-slate-300 hover:border-[#E85D04]"
                >
                  Continue to profile setup
                </Link>
              )}
            </div>

            <div className="pt-3 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between text-xs">
              <button
                type="button"
                onClick={() => void logout({ redirectTo: '/signup' })}
                className="inline-flex items-center gap-1.5 text-slate-500 hover:text-rose-600 dark:hover:text-rose-400"
              >
                <LogOut className="w-3.5 h-3.5" /> Change email / Log out
              </button>
              <Link to="/community" className="text-[#E85D04] font-semibold hover:underline">
                Browse feed
              </Link>
            </div>
          </div>
        ) : (
          <div className="space-y-4">
            <div className="inline-flex items-center gap-2 text-[#E85D04]">
              <Mail className="w-5 h-5" />
              <span className="font-mono text-xs uppercase tracking-[0.16em]">
                Email Verification
              </span>
            </div>
            <h1 className="font-display font-extrabold text-2xl text-slate-950 dark:text-white">
              {errorMsg ? 'Verification link expired or invalid' : 'Sign in to verify your email'}
            </h1>
            {errorMsg ? (
              <div
                role="alert"
                className="rounded-lg bg-rose-500/10 border border-rose-500/30 px-3.5 py-2.5 text-xs text-rose-600 dark:text-rose-400"
              >
                {errorMsg}
              </div>
            ) : (
              <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
                Open the verification link sent to your email address, or sign in to request a new
                verification link.
              </p>
            )}
            <Link
              to="/login"
              className="block w-full text-center rounded-lg bg-[#E85D04] px-4 py-3 text-sm font-semibold text-white hover:bg-[#d15203]"
            >
              Go to Sign In
            </Link>
          </div>
        )}
      </div>
    </div>
  );
}

export default VerifyEmailPage;

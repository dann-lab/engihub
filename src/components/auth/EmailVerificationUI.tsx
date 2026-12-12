import React, { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { CheckCircle2, LogOut, Mail, RefreshCw, ShieldAlert, X } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { mapAuthStepError } from '../../lib/firestoreErrors';

const RESEND_COOLDOWN_SECONDS = 60;

export function EmailVerificationBanner() {
  const location = useLocation();
  const { authStatus, firebaseUser, isEmailVerified, resendVerificationEmail } = useAuth();
  const { toast } = useToast();
  const [sending, setSending] = useState(false);
  const [cooldown, setCooldown] = useState(0);

  useEffect(() => {
    if (cooldown <= 0) return;
    const t = window.setInterval(() => {
      setCooldown((prev) => (prev <= 1 ? 0 : prev - 1));
    }, 1000);
    return () => window.clearInterval(t);
  }, [cooldown]);

  if (authStatus !== 'signedIn' || !firebaseUser || isEmailVerified) {
    return null;
  }

  const hiddenPaths = ['/verify-email', '/login', '/signup', '/forgot-password', '/auth'];
  if (hiddenPaths.includes(location.pathname)) {
    return null;
  }

  const handleResend = async () => {
    if (sending || cooldown > 0) return;
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      toast('You appear to be offline. Check your internet and try again.', 'error');
      return;
    }
    setSending(true);
    try {
      await resendVerificationEmail();
      setCooldown(RESEND_COOLDOWN_SECONDS);
      toast(`Verification email sent to ${firebaseUser.email || 'your inbox'}.`, 'success');
    } catch (err: unknown) {
      const mapped = mapAuthStepError('email-verification', err);
      toast(mapped.friendlyMessage, 'error');
    } finally {
      setSending(false);
    }
  };

  return (
    <div
      role="status"
      className="border-b border-amber-500/35 bg-amber-500/10 px-4 py-2.5 text-xs text-amber-900 dark:text-amber-200"
    >
      <div className="max-w-7xl mx-auto flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex items-center gap-2 min-w-0">
          <Mail className="w-4 h-4 text-[#E85D04] shrink-0" />
          <p className="font-medium truncate">
            Verify your email to post, message, and invite
            {firebaseUser.email ? (
              <span className="hidden sm:inline text-amber-800/80 dark:text-amber-200/80">
                {' '}
                ({firebaseUser.email})
              </span>
            ) : null}
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            disabled={sending || cooldown > 0}
            onClick={() => void handleResend()}
            className="rounded-md bg-[#E85D04] px-3 py-1 text-[11px] font-semibold text-white hover:bg-[#d15203] disabled:opacity-55 transition-colors"
          >
            {sending ? 'Sending...' : cooldown > 0 ? `Resend (${cooldown}s)` : 'Resend'}
          </button>
          <Link
            to="/verify-email"
            className="rounded-md border border-amber-600/35 dark:border-amber-400/35 px-2.5 py-1 text-[11px] font-semibold hover:border-[#E85D04] hover:text-[#E85D04] transition-colors"
          >
            Verify email
          </Link>
        </div>
      </div>
    </div>
  );
}

export function EmailVerificationModal() {
  const navigate = useNavigate();
  const {
    firebaseUser,
    isEmailVerified,
    verificationModalAction,
    closeVerificationPrompt,
    resendVerificationEmail,
    refreshVerificationStatus,
    logout,
  } = useAuth();
  const { toast } = useToast();

  const [sending, setSending] = useState(false);
  const [checking, setChecking] = useState(false);
  const [cooldown, setCooldown] = useState(0);
  const [statusError, setStatusError] = useState('');

  useEffect(() => {
    if (!verificationModalAction) {
      setStatusError('');
    }
  }, [verificationModalAction]);

  useEffect(() => {
    if (cooldown <= 0) return;
    const t = window.setInterval(() => {
      setCooldown((prev) => (prev <= 1 ? 0 : prev - 1));
    }, 1000);
    return () => window.clearInterval(t);
  }, [cooldown]);

  if (!verificationModalAction || !firebaseUser || isEmailVerified) {
    return null;
  }

  const handleResend = async () => {
    if (sending || cooldown > 0) return;
    setStatusError('');
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      setStatusError('You appear to be offline. Check your internet and try again.');
      return;
    }
    setSending(true);
    try {
      await resendVerificationEmail();
      setCooldown(RESEND_COOLDOWN_SECONDS);
      toast('Verification link resent! Check your inbox and spam folder.', 'success');
    } catch (err: unknown) {
      const mapped = mapAuthStepError('email-verification', err);
      setStatusError(mapped.friendlyMessage);
    } finally {
      setSending(false);
    }
  };

  const handleCheckVerified = async () => {
    setStatusError('');
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      setStatusError('You appear to be offline. Check your internet and try again.');
      return;
    }
    setChecking(true);
    try {
      const ok = await refreshVerificationStatus();
      if (ok) {
        toast('Email verified! You now have full community access.', 'success');
        closeVerificationPrompt();
      } else {
        setStatusError(
          'Your email is not verified yet. Open the link we sent to your inbox, then click again.'
        );
      }
    } catch (err: unknown) {
      const mapped = mapAuthStepError('email-verification', err);
      setStatusError(mapped.friendlyMessage);
    } finally {
      setChecking(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="verify-modal-title"
      onClick={closeVerificationPrompt}
      className="fixed inset-0 z-[115] bg-slate-950/75 flex items-center justify-center p-4"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-md rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#151B23] p-6 space-y-5 shadow-2xl"
      >
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2.5 text-[#E85D04]">
            <ShieldAlert className="w-5 h-5 shrink-0" />
            <h2
              id="verify-modal-title"
              className="font-display font-bold text-lg text-slate-950 dark:text-white"
            >
              Verify your email to {verificationModalAction}
            </h2>
          </div>
          <button
            type="button"
            aria-label="Close"
            onClick={closeVerificationPrompt}
            className="text-slate-400 hover:text-slate-700 dark:hover:text-white"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
          You can browse the feed and set up your profile anytime. To keep campus threads spam-free,
          please confirm{' '}
          <strong className="text-slate-900 dark:text-white break-all">
            {firebaseUser.email || 'your email'}
          </strong>{' '}
          before posting, messaging, or sending invites.
        </p>

        {statusError && (
          <div
            role="alert"
            className="rounded-lg bg-rose-500/10 border border-rose-500/30 px-3.5 py-2.5 text-xs text-rose-600 dark:text-rose-400"
          >
            {statusError}
          </div>
        )}

        <div className="space-y-2.5">
          <button
            type="button"
            disabled={checking}
            onClick={() => void handleCheckVerified()}
            className="w-full inline-flex items-center justify-center gap-2 rounded-lg bg-[#E85D04] px-4 py-2.5 text-xs font-semibold text-white hover:bg-[#d15203] disabled:opacity-50 transition-colors"
          >
            <CheckCircle2 className="w-4 h-4" />
            {checking ? 'Checking verification...' : "I've verified, continue"}
          </button>

          <button
            type="button"
            disabled={sending || cooldown > 0}
            onClick={() => void handleResend()}
            className="w-full inline-flex items-center justify-center gap-2 rounded-lg border border-slate-300 dark:border-slate-700 px-4 py-2.5 text-xs font-semibold text-slate-800 dark:text-slate-200 hover:border-[#E85D04] disabled:opacity-50 transition-colors"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${sending ? 'animate-spin' : ''}`} />
            {sending
              ? 'Sending verification email...'
              : cooldown > 0
                ? `Resend email in ${cooldown}s`
                : 'Resend verification email'}
          </button>
        </div>

        <div className="flex items-center justify-between pt-2 border-t border-slate-200 dark:border-slate-800 text-xs">
          <button
            type="button"
            onClick={() => {
              closeVerificationPrompt();
              navigate('/verify-email');
            }}
            className="font-semibold text-[#E85D04] hover:underline"
          >
            Open verification page
          </button>

          <button
            type="button"
            onClick={() => void logout({ redirectTo: '/login' })}
            className="inline-flex items-center gap-1 text-slate-500 hover:text-rose-600 dark:hover:text-rose-400"
          >
            <LogOut className="w-3.5 h-3.5" /> Change email / Log out
          </button>
        </div>
      </div>
    </div>
  );
}

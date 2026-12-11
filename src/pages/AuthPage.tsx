import React, { useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { CheckCircle2, Mail, RefreshCw, ShieldCheck } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { friendlyAuthError } from '../lib/firestoreErrors';
import { NigineLogo } from '../components/ui/NigineLogo';

export function AuthPage() {
  const [params] = useSearchParams();
  const refParam = params.get('ref')?.trim().toLowerCase() || '';
  const navigate = useNavigate();
  const { toast } = useToast();
  const {
    firebaseUser,
    profile,
    isEmailVerified,
    needsOnboarding,
    signInWithEmail,
    signUpWithEmail,
    signInWithGoogle,
    resendVerificationEmail,
    refreshVerificationStatus,
    logout,
  } = useAuth();

  const [mode, setMode] = useState<'signin' | 'signup'>(refParam ? 'signup' : 'signin');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (refParam) {
      window.sessionStorage.setItem('nigine_ref', refParam);
    }
  }, [refParam]);

  useEffect(() => {
    if (firebaseUser && isEmailVerified) {
      if (profile) navigate('/community', { replace: true });
      else if (needsOnboarding) navigate('/onboarding', { replace: true });
    }
  }, [firebaseUser, isEmailVerified, profile, needsOnboarding, navigate]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (!email.trim() || !password) {
      setError('Enter your email and password.');
      return;
    }
    setBusy(true);
    try {
      if (mode === 'signup') {
        await signUpWithEmail(email, password);
        toast('Account created! Check your inbox for the verification link.', 'success');
      } else {
        await signInWithEmail(email, password);
        toast('Signed in to NIGINE.', 'success');
      }
    } catch (err: unknown) {
      const code = (err as { code?: string })?.code;
      setError(friendlyAuthError(code));
    } finally {
      setBusy(false);
    }
  };

  const handleGoogle = async () => {
    setError('');
    setBusy(true);
    try {
      await signInWithGoogle();
      toast('Signed in with Google.', 'success');
    } catch (err: unknown) {
      const code = (err as { code?: string })?.code;
      setError(friendlyAuthError(code));
    } finally {
      setBusy(false);
    }
  };

  // Email verification gate
  if (firebaseUser && !isEmailVerified) {
    return (
      <div className="min-h-[75vh] flex items-center justify-center px-4 py-14 blueprint-grid">
        <div className="max-w-md w-full rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#151B23] p-8 space-y-5 text-center">
          <Mail className="w-10 h-10 text-[#E85D04] mx-auto" />
          <h1 className="font-display font-bold text-2xl text-slate-950 dark:text-white">
            Verify your email address
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
            We sent a verification link to <strong className="text-slate-900 dark:text-white">{firebaseUser.email}</strong>. Click the link in your inbox (or spam folder), then refresh below to finish setting up your Nigerian student profile.
          </p>
          <div className="space-y-2.5 pt-2">
            <button
              type="button"
              disabled={busy}
              onClick={async () => {
                setBusy(true);
                const verified = await refreshVerificationStatus();
                setBusy(false);
                if (verified) {
                  toast('Email verified! Continuing to onboarding.', 'success');
                  navigate('/onboarding');
                } else {
                  toast('Still waiting on verification. Click the link in your email first.', 'info');
                }
              }}
              className="w-full inline-flex items-center justify-center gap-2 rounded-lg bg-[#E85D04] px-4 py-3 text-sm font-semibold text-white hover:bg-[#d15203]"
            >
              <RefreshCw className="w-4 h-4" />
              I have verified my email
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={async () => {
                try {
                  await resendVerificationEmail();
                  toast('Verification email sent again.', 'success');
                } catch {
                  toast('Wait a minute before requesting another email.', 'error');
                }
              }}
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 px-4 py-2.5 text-xs font-semibold text-slate-700 dark:text-slate-300 hover:border-[#E85D04]"
            >
              Resend verification link
            </button>
            <button
              type="button"
              onClick={() => void logout()}
              className="text-xs text-slate-500 hover:text-slate-800 dark:hover:text-slate-200 pt-2"
            >
              Use a different account
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-[78vh] flex items-center justify-center px-4 py-12 blueprint-grid">
      <div className="max-w-md w-full rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#151B23] p-6 sm:p-8 space-y-6">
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
              setError('');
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
              setError('');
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
            <path fill="#4285F4" d="M23.7 12.3c0-.8-.1-1.6-.2-2.4H12v4.6h6.6c-.3 1.5-1.1 2.8-2.4 3.6v3h3.9c2.3-2.1 3.6-5.2 3.6-8.8z" />
            <path fill="#34A853" d="M12 24c3.2 0 6-1.1 8-2.9l-3.9-3c-1.1.7-2.5 1.2-4.1 1.2-3.2 0-5.9-2.1-6.8-5H1.2v3.1C3.2 21.3 7.3 24 12 24z" />
            <path fill="#FBBC05" d="M5.2 14.3c-.2-.7-.4-1.5-.4-2.3s.1-1.6.4-2.3V6.6H1.2C.4 8.2 0 10.1 0 12s.4 3.8 1.2 5.4l4-3.1z" />
            <path fill="#EA4335" d="M12 4.8c1.8 0 3.3.6 4.6 1.8l3.4-3.4C17.9 1.2 15.2 0 12 0 7.3 0 3.2 2.7 1.2 6.6l4 3.1c.9-2.9 3.6-4.9 6.8-4.9z" />
          </svg>
          Continue with Google
        </button>

        <div className="relative flex items-center justify-center text-xs text-slate-400">
          <span className="w-full border-t border-slate-200 dark:border-slate-800" />
          <span className="bg-white dark:bg-[#151B23] px-3 whitespace-nowrap">or with email</span>
          <span className="w-full border-t border-slate-200 dark:border-slate-800" />
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          {error && (
            <p role="alert" className="rounded-lg bg-rose-500/10 border border-rose-500/30 px-3.5 py-2.5 text-xs text-rose-600 dark:text-rose-400">
              {error}
            </p>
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

          <button
            type="submit"
            disabled={busy}
            className="w-full rounded-lg bg-[#E85D04] px-4 py-3 text-sm font-semibold text-white hover:bg-[#d15203] disabled:opacity-50 transition-colors"
          >
            {busy ? 'Please wait...' : mode === 'signup' ? 'Create Account & Verify Email' : 'Sign In'}
          </button>
        </form>

        <div className="flex items-start gap-2 text-xs text-slate-500 pt-2">
          <ShieldCheck className="w-4 h-4 text-emerald-500 shrink-0 mt-0.5" />
          <span>
            Email verification is required before posting. You can also explore{' '}
            <Link to="/resources" className="text-[#E85D04] hover:underline">
              calculators &amp; resources
            </Link>{' '}
            without signing in.
          </span>
        </div>
      </div>
    </div>
  );
}

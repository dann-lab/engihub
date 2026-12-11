import React from 'react';
import { Link, Navigate, useLocation, useSearchParams } from 'react-router-dom';
import { Shield } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { NigineLogo } from '../ui/NigineLogo';

const AUTH_PATHS = new Set(['/login', '/signup', '/auth', '/forgot-password']);

/**
 * Only allow safe, relative internal paths as post-login redirect targets.
 */
export function sanitizeReturnPath(raw?: string | null): string {
  if (!raw) return '/community';
  const trimmed = raw.trim();
  if (!trimmed.startsWith('/') || trimmed.startsWith('//')) return '/community';
  const pathnameOnly = trimmed.split('?')[0].split('#')[0];
  if (AUTH_PATHS.has(pathnameOnly)) return '/community';
  return trimmed;
}

/**
 * Branded full-screen loader shown while Firebase Auth resolves the live session.
 * Prevents any flash of protected content or premature redirect.
 */
export function AuthLoadingScreen() {
  return (
    <div
      role="status"
      aria-live="polite"
      className="min-h-screen w-full flex flex-col items-center justify-center gap-5 bg-[#F7F6F2] dark:bg-[#0D1117] px-6 blueprint-grid"
    >
      <NigineLogo />
      <div className="flex items-center gap-3">
        <div className="w-5 h-5 rounded-full border-2 border-slate-300 dark:border-slate-700 border-t-[#E85D04] animate-spin" />
        <span className="font-mono text-xs uppercase tracking-[0.16em] text-slate-600 dark:text-slate-400">
          Verifying session...
        </span>
      </div>
    </div>
  );
}

interface RequireAuthProps {
  children: React.ReactNode;
  allowOnboarding?: boolean;
}

/**
 * Protects every private route (feed, tutor, CBT, notes, courses, SIWES, profile,
 * messages, notifications, bookmarks, rooms, invites, settings).
 */
export function RequireAuth({ children, allowOnboarding = false }: RequireAuthProps) {
  const { authStatus, needsOnboarding } = useAuth();
  const location = useLocation();

  if (authStatus === 'loading') {
    return <AuthLoadingScreen />;
  }

  if (authStatus === 'signedOut') {
    const fullTarget = `${location.pathname}${location.search}${location.hash}`;
    const search = new URLSearchParams(location.search);
    const refCode = search.get('ref')?.trim();

    if (refCode) {
      const nextParams = new URLSearchParams({
        ref: refCode,
        from: fullTarget,
      });
      return <Navigate to={`/signup?${nextParams.toString()}`} replace />;
    }

    const nextParams = new URLSearchParams({ from: fullTarget });
    return <Navigate to={`/login?${nextParams.toString()}`} replace />;
  }

  if (needsOnboarding && !allowOnboarding) {
    const fullTarget = `${location.pathname}${location.search}${location.hash}`;
    return <Navigate to={`/onboarding?from=${encodeURIComponent(fullTarget)}`} replace />;
  }

  return <>{children}</>;
}

/**
 * Protects admin-only routes (/admin, /status).
 */
export function RequireAdmin({ children }: { children: React.ReactNode }) {
  const { authStatus, isAdmin } = useAuth();
  const location = useLocation();

  if (authStatus === 'loading') {
    return <AuthLoadingScreen />;
  }

  if (authStatus === 'signedOut') {
    const fullTarget = `${location.pathname}${location.search}${location.hash}`;
    return <Navigate to={`/login?from=${encodeURIComponent(fullTarget)}`} replace />;
  }

  if (!isAdmin) {
    return (
      <div className="max-w-lg mx-auto px-4 py-20 text-center space-y-4">
        <Shield className="w-10 h-10 text-[#E85D04] mx-auto" />
        <h1 className="font-display font-bold text-2xl text-slate-950 dark:text-white">
          Admin Access Required
        </h1>
        <p className="text-sm text-slate-600 dark:text-slate-400">
          This area is restricted to NIGINE platform administrators.
        </p>
        <Link
          to="/community"
          className="inline-block rounded-lg bg-[#E85D04] px-5 py-2.5 text-xs font-semibold text-white"
        >
          Back to Feed
        </Link>
      </div>
    );
  }

  return <>{children}</>;
}

/**
 * Wraps /login, /signup, /auth, and /forgot-password.
 * Redirects already signed-in users straight to their `from` destination or /community.
 */
export function PublicOnlyAuthRoute({ children }: { children: React.ReactNode }) {
  const { authStatus, needsOnboarding } = useAuth();
  const [params] = useSearchParams();

  if (authStatus === 'loading') {
    return <AuthLoadingScreen />;
  }

  if (authStatus === 'signedIn') {
    const destination = sanitizeReturnPath(params.get('from'));
    if (needsOnboarding) {
      return (
        <Navigate
          to={
            destination && destination !== '/community'
              ? `/onboarding?from=${encodeURIComponent(destination)}`
              : '/onboarding'
          }
          replace
        />
      );
    }
    return <Navigate to={destination} replace />;
  }

  return <>{children}</>;
}

/**
 * Convenience redirect for /profile and /settings -> logged-in user's profile page.
 */
export function OwnProfileRedirect() {
  const { profile } = useAuth();
  if (!profile?.username) {
    return <Navigate to="/onboarding" replace />;
  }
  return <Navigate to={`/u/${profile.username}`} replace />;
}

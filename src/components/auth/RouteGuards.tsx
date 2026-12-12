import React from 'react';
import { Link, Navigate, useLocation, useSearchParams } from 'react-router-dom';
import { Shield } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';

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
 * Lightweight skeleton shell shown briefly (<= 2s) ONLY on protected routes
 * when a returning signed-in hint is present in localStorage.
 * Public pages, login, and signup never wait for this.
 */
export function AppSkeletonShell() {
  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-10 space-y-6 animate-pulse">
      <div className="h-8 w-56 rounded-lg bg-slate-200 dark:bg-slate-800" />
      <div className="h-4 w-80 max-w-full rounded bg-slate-200/80 dark:bg-slate-800/80" />
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4 pt-2">
        <div className="h-36 rounded-xl bg-slate-200/70 dark:bg-slate-800/70" />
        <div className="h-36 rounded-xl bg-slate-200/70 dark:bg-slate-800/70" />
        <div className="h-36 rounded-xl bg-slate-200/70 dark:bg-slate-800/70" />
      </div>
    </div>
  );
}

interface RequireAuthProps {
  children: React.ReactNode;
  allowOnboarding?: boolean;
}

/**
 * Protects private routes (feed, tutor, CBT, notes, courses, SIWES, profile,
 * messages, notifications, bookmarks, rooms, invites, tickets, onboarding).
 * Logged-out visitors never reach /onboarding — they are sent straight to /login.
 */
export function RequireAuth({ children, allowOnboarding = false }: RequireAuthProps) {
  const { authStatus, firebaseUser, profile, profileHydrated, needsOnboarding } = useAuth();
  const location = useLocation();

  if (authStatus === 'loading') {
    return <AppSkeletonShell />;
  }

  if (authStatus === 'signedOut' || !firebaseUser) {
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

  if (allowOnboarding) {
    // Fully onboarded users opening /onboarding go directly to the home feed or `from`
    if (profileHydrated && profile) {
      const search = new URLSearchParams(location.search);
      const destination = sanitizeReturnPath(search.get('from'));
      return <Navigate to={destination} replace />;
    }
    return <>{children}</>;
  }

  if (needsOnboarding) {
    const fullTarget = `${location.pathname}${location.search}${location.hash}`;
    return <Navigate to={`/onboarding?from=${encodeURIComponent(fullTarget)}`} replace />;
  }

  return <>{children}</>;
}

/**
 * Protects admin-only routes (/admin, /status).
 */
export function RequireAdmin({ children }: { children: React.ReactNode }) {
  const { authStatus, firebaseUser, isAdmin } = useAuth();
  const location = useLocation();

  if (authStatus === 'loading') {
    return <AppSkeletonShell />;
  }

  if (authStatus === 'signedOut' || !firebaseUser) {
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
 * Renders IMMEDIATELY without waiting on Firebase Auth.
 * Once Firebase confirms an active user:
 *  - Fully onboarded users -> home feed (/community or `from`)
 *  - Incomplete users -> /onboarding
 */
export function PublicOnlyAuthRoute({ children }: { children: React.ReactNode }) {
  const { authStatus, firebaseUser, profile, profileHydrated, needsOnboarding } = useAuth();
  const [params] = useSearchParams();

  if (authStatus === 'signedIn' && firebaseUser && profileHydrated) {
    const destination = sanitizeReturnPath(params.get('from'));
    if (profile) {
      return <Navigate to={destination} replace />;
    }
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
  }

  return <>{children}</>;
}

/**
 * Convenience redirect for /profile and /settings -> logged-in user's profile page.
 */
export function OwnProfileRedirect() {
  const { profile, profileHydrated } = useAuth();
  if (!profileHydrated && !profile) {
    return <AppSkeletonShell />;
  }
  if (!profile?.username) {
    return <Navigate to="/onboarding" replace />;
  }
  return <Navigate to={`/u/${profile.username}`} replace />;
}

import React, { Suspense, lazy, useEffect, useState } from 'react';
import { BrowserRouter, Route, Routes, useLocation } from 'react-router-dom';
import { AnimatePresence, motion } from 'framer-motion';
import { ThemeProvider } from './context/ThemeContext';
import { ToastProvider } from './context/ToastContext';
import { AuthProvider, useAuth } from './context/AuthContext';
import {
  OwnProfileRedirect,
  PublicOnlyAuthRoute,
  RequireAdmin,
  RequireAuth,
} from './components/auth/RouteGuards';
import { SmoothScrollProvider } from './components/ui/SmoothScrollProvider';
import { ErrorBoundary } from './components/ui/ErrorBoundary';
import { OfflineIndicator } from './components/ui/OfflineIndicator';
import { Navbar } from './components/layout/Navbar';
import { Footer } from './components/layout/Footer';
import { MobileBottomNav } from './components/layout/MobileBottomNav';
import {
  EmailVerificationBanner,
  EmailVerificationModal,
} from './components/auth/EmailVerificationUI';
import { EventReminderWatcher } from './components/events/EventReminderWatcher';

const CustomCursor = lazy(() =>
  import('./components/ui/CustomCursor').then((m) => ({ default: m.CustomCursor }))
);

// Eager HomePage for fast first paint; code-split secondary routes for slow networks
import { HomePage } from './pages/HomePage';

const TutorPage = lazy(() => import('./pages/TutorPage'));
const NotesPage = lazy(() => import('./pages/NotesPage'));
const CbtPage = lazy(() => import('./pages/CbtPage'));
const CoursesPage = lazy(() => import('./pages/CoursesPage'));
const SiwesPage = lazy(() => import('./pages/SiwesPage'));
const GpaPage = lazy(() => import('./pages/GpaPage').then((m) => ({ default: m.GpaPage })));
const PlayPage = lazy(() => import('./pages/PlayPage').then((m) => ({ default: m.PlayPage })));

const AboutPage = lazy(() => import('./pages/AboutPage').then((m) => ({ default: m.AboutPage })));
const ResourcesPage = lazy(() => import('./pages/ResourcesPage').then((m) => ({ default: m.ResourcesPage })));
const EventsPage = lazy(() => import('./pages/EventsPage').then((m) => ({ default: m.EventsPage })));
const BlogPage = lazy(() => import('./pages/BlogPage').then((m) => ({ default: m.BlogPage })));
const BlogDetailPage = lazy(() => import('./pages/BlogDetailPage').then((m) => ({ default: m.BlogDetailPage })));
const ContactPage = lazy(() => import('./pages/ContactPage').then((m) => ({ default: m.ContactPage })));
const AuthPage = lazy(() => import('./pages/AuthPage').then((m) => ({ default: m.AuthPage })));
const VerifyEmailPage = lazy(() => import('./pages/VerifyEmailPage').then((m) => ({ default: m.VerifyEmailPage })));
const OnboardingPage = lazy(() => import('./pages/OnboardingPage').then((m) => ({ default: m.OnboardingPage })));
const CommunityFeedPage = lazy(() => import('./pages/CommunityFeedPage').then((m) => ({ default: m.CommunityFeedPage })));
const PostDetailPage = lazy(() => import('./pages/PostDetailPage').then((m) => ({ default: m.PostDetailPage })));
const RoomsPage = lazy(() => import('./pages/RoomsPage').then((m) => ({ default: m.RoomsPage })));
const MessagesPage = lazy(() => import('./pages/MessagesPage').then((m) => ({ default: m.MessagesPage })));
const NotificationsPage = lazy(() => import('./pages/NotificationsPage').then((m) => ({ default: m.NotificationsPage })));
const BookmarksPage = lazy(() => import('./pages/BookmarksPage').then((m) => ({ default: m.BookmarksPage })));
const InvitesPage = lazy(() => import('./pages/InvitesPage').then((m) => ({ default: m.InvitesPage })));
const ProfilePage = lazy(() => import('./pages/ProfilePage').then((m) => ({ default: m.ProfilePage })));
const AdminPage = lazy(() => import('./pages/AdminPage').then((m) => ({ default: m.AdminPage })));
const StatusPage = lazy(() => import('./pages/StatusPage').then((m) => ({ default: m.StatusPage })));
const MyTicketsPage = lazy(() => import('./pages/MyTicketsPage').then((m) => ({ default: m.MyTicketsPage })));
const NotFoundPage = lazy(() => import('./pages/NotFoundPage').then((m) => ({ default: m.NotFoundPage })));

function PageLoader() {
  return (
    <div className="min-h-[60vh] flex items-center justify-center">
      <div className="w-7 h-7 rounded-full border-2 border-slate-300 dark:border-slate-700 border-t-[#E85D04] animate-spin" />
    </div>
  );
}

function ProfileErrorBanner() {
  const { profileError, clearProfileError } = useAuth();
  if (!profileError) return null;
  return (
    <div
      role="alert"
      className="border-b border-rose-500/30 bg-rose-500/10 px-4 py-2.5 text-xs text-rose-700 dark:text-rose-300"
    >
      <div className="max-w-7xl mx-auto flex items-start justify-between gap-3">
        <div className="space-y-0.5">
          <p className="font-medium">{profileError.friendlyMessage}</p>
          <p className="font-mono text-[10px] opacity-80">
            Step: {profileError.step} · Code: {profileError.code}
          </p>
        </div>
        <button
          type="button"
          onClick={clearProfileError}
          className="shrink-0 font-semibold underline hover:no-underline"
        >
          Dismiss
        </button>
      </div>
    </div>
  );
}

function GoogleMapsQuotaBanner() {
  const [quotaHit, setQuotaHit] = useState(false);

  useEffect(() => {
    const handler = () => setQuotaHit(true);
    window.addEventListener('gmp-quota-exceeded', handler);
    return () => window.removeEventListener('gmp-quota-exceeded', handler);
  }, []);

  if (!quotaHit) return null;
  return (
    <div
      role="alert"
      className="sticky top-0 z-[120] border-b border-amber-500/40 bg-amber-50 dark:bg-amber-950/90 px-4 py-2 text-xs text-amber-900 dark:text-amber-100"
    >
      <div className="max-w-7xl mx-auto flex items-center justify-between gap-3">
        <p>
          <strong>Google Maps free demo quota reached</strong> — switch to a billed key or manage your API setup.{' '}
          <a
            href="https://developers.google.com/maps/ai/ai-studio?utm_campaign=gmp_mcp_codeassist_v1_aistudio#quota_exceeded_errors"
            target="_blank"
            rel="noopener noreferrer"
            className="font-semibold underline hover:no-underline"
          >
            View quota guidance
          </a>
        </p>
        <button
          type="button"
          onClick={() => setQuotaHit(false)}
          className="shrink-0 font-semibold underline hover:no-underline"
        >
          Dismiss
        </button>
      </div>
    </div>
  );
}

function AnimatedRoutes() {
  const location = useLocation();
  const hideFooter =
    location.pathname.startsWith('/community') ||
    location.pathname.startsWith('/u/') ||
    location.pathname.startsWith('/tutor');

  return (
    <div className="min-h-screen flex flex-col bg-[#F7F6F2] text-[#0D1117] dark:bg-[#0D1117] dark:text-[#F7F6F2] transition-colors duration-200">
      <GoogleMapsQuotaBanner />
      <Navbar />
      <EmailVerificationBanner />
      <EmailVerificationModal />
      <ProfileErrorBanner />
      <EventReminderWatcher />
      <div className="flex-1">
        <AnimatePresence mode="wait">
          <motion.div
            key={location.pathname}
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2, ease: 'easeOut' }}
          >
            <Suspense fallback={<PageLoader />}>
              <Routes location={location}>
                {/* Public Landing & Info Routes */}
                <Route path="/" element={<HomePage />} />
                <Route path="/about" element={<AboutPage />} />
                <Route path="/resources" element={<ResourcesPage />} />
                <Route path="/events" element={<EventsPage />} />
                <Route path="/blog" element={<BlogPage />} />
                <Route path="/blog/:slug" element={<BlogDetailPage />} />
                <Route path="/contact" element={<ContactPage />} />
                <Route
                  path="/tickets"
                  element={
                    <RequireAuth>
                      <MyTicketsPage />
                    </RequireAuth>
                  }
                />

                {/* Public-Only Auth Routes (redirect signed-in users to home feed / `from`) */}
                <Route
                  path="/login"
                  element={
                    <PublicOnlyAuthRoute>
                      <AuthPage />
                    </PublicOnlyAuthRoute>
                  }
                />
                <Route
                  path="/signup"
                  element={
                    <PublicOnlyAuthRoute>
                      <AuthPage />
                    </PublicOnlyAuthRoute>
                  }
                />
                <Route
                  path="/forgot-password"
                  element={
                    <PublicOnlyAuthRoute>
                      <AuthPage />
                    </PublicOnlyAuthRoute>
                  }
                />
                <Route
                  path="/auth"
                  element={
                    <PublicOnlyAuthRoute>
                      <AuthPage />
                    </PublicOnlyAuthRoute>
                  }
                />
                <Route path="/verify-email" element={<VerifyEmailPage />} />

                {/* Private Onboarding Route */}
                <Route
                  path="/onboarding"
                  element={
                    <RequireAuth allowOnboarding>
                      <OnboardingPage />
                    </RequireAuth>
                  }
                />

                {/* Private Study & SIWES Routes */}
                <Route
                  path="/tutor"
                  element={
                    <RequireAuth>
                      <TutorPage />
                    </RequireAuth>
                  }
                />
                <Route
                  path="/notes"
                  element={
                    <RequireAuth>
                      <NotesPage />
                    </RequireAuth>
                  }
                />
                <Route
                  path="/cbt"
                  element={
                    <RequireAuth>
                      <CbtPage />
                    </RequireAuth>
                  }
                />
                <Route
                  path="/courses"
                  element={
                    <RequireAuth>
                      <CoursesPage />
                    </RequireAuth>
                  }
                />
                <Route
                  path="/siwes"
                  element={
                    <RequireAuth>
                      <SiwesPage />
                    </RequireAuth>
                  }
                />
                <Route
                  path="/gpa"
                  element={
                    <RequireAuth>
                      <GpaPage />
                    </RequireAuth>
                  }
                />
                <Route
                  path="/play"
                  element={
                    <RequireAuth>
                      <PlayPage />
                    </RequireAuth>
                  }
                />

                {/* Private Community, Messages & Profile Routes */}
                <Route
                  path="/community"
                  element={
                    <RequireAuth>
                      <CommunityFeedPage />
                    </RequireAuth>
                  }
                />
                <Route
                  path="/community/post/:id"
                  element={
                    <RequireAuth>
                      <PostDetailPage />
                    </RequireAuth>
                  }
                />
                <Route
                  path="/community/rooms"
                  element={
                    <RequireAuth>
                      <RoomsPage />
                    </RequireAuth>
                  }
                />
                <Route
                  path="/community/rooms/:roomId"
                  element={
                    <RequireAuth>
                      <RoomsPage />
                    </RequireAuth>
                  }
                />
                <Route
                  path="/community/messages"
                  element={
                    <RequireAuth>
                      <MessagesPage />
                    </RequireAuth>
                  }
                />
                <Route
                  path="/community/notifications"
                  element={
                    <RequireAuth>
                      <NotificationsPage />
                    </RequireAuth>
                  }
                />
                <Route
                  path="/community/bookmarks"
                  element={
                    <RequireAuth>
                      <BookmarksPage />
                    </RequireAuth>
                  }
                />
                <Route
                  path="/community/invites"
                  element={
                    <RequireAuth>
                      <InvitesPage />
                    </RequireAuth>
                  }
                />
                <Route
                  path="/u/:username"
                  element={
                    <RequireAuth>
                      <ProfilePage />
                    </RequireAuth>
                  }
                />
                <Route
                  path="/profile"
                  element={
                    <RequireAuth>
                      <OwnProfileRedirect />
                    </RequireAuth>
                  }
                />
                <Route
                  path="/settings"
                  element={
                    <RequireAuth>
                      <OwnProfileRedirect defaultTab="settings" />
                    </RequireAuth>
                  }
                />

                {/* Admin-Only Routes */}
                <Route
                  path="/admin"
                  element={
                    <RequireAdmin>
                      <AdminPage />
                    </RequireAdmin>
                  }
                />
                <Route
                  path="/status"
                  element={
                    <RequireAdmin>
                      <StatusPage />
                    </RequireAdmin>
                  }
                />

                <Route path="*" element={<NotFoundPage />} />
              </Routes>
            </Suspense>
          </motion.div>
        </AnimatePresence>
      </div>
      {!hideFooter ? (
        <Footer />
      ) : (
        <div className="border-t border-slate-200/80 dark:border-slate-800/80 bg-[#F1EFE9]/70 dark:bg-[#090D12]/80 px-4 py-3 text-center text-[11px] text-slate-500 dark:text-slate-400">
          © {new Date().getFullYear()} NIGINE · Built by{' '}
          <a
            href="https://dannisflow.netlify.app"
            target="_blank"
            rel="noopener noreferrer"
            className="font-semibold text-slate-700 dark:text-slate-200 hover:text-[#E85D04] underline underline-offset-2"
          >
            Dannistec
          </a>
        </div>
      )}
      <MobileBottomNav />
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <ThemeProvider>
        <ToastProvider>
          <BrowserRouter>
            <AuthProvider>
              <SmoothScrollProvider>
                <Suspense fallback={null}>
                  <CustomCursor />
                </Suspense>
                <OfflineIndicator />
                <AnimatedRoutes />
              </SmoothScrollProvider>
            </AuthProvider>
          </BrowserRouter>
        </ToastProvider>
      </ThemeProvider>
    </ErrorBoundary>
  );
}

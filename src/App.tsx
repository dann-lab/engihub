import React, { Suspense, lazy } from 'react';
import { BrowserRouter, Route, Routes, useLocation } from 'react-router-dom';
import { AnimatePresence, motion } from 'framer-motion';
import { ThemeProvider } from './context/ThemeContext';
import { ToastProvider } from './context/ToastContext';
import { AuthProvider } from './context/AuthContext';
import { SmoothScrollProvider } from './components/ui/SmoothScrollProvider';
import { ErrorBoundary } from './components/ui/ErrorBoundary';
import { CustomCursor } from './components/ui/CustomCursor';
import { OfflineIndicator } from './components/ui/OfflineIndicator';
import { Navbar } from './components/layout/Navbar';
import { Footer } from './components/layout/Footer';
import { MobileBottomNav } from './components/layout/MobileBottomNav';

// Eager HomePage for fast first paint; code-split secondary routes for slow networks
import { HomePage } from './pages/HomePage';

const TutorPage = lazy(() => import('./pages/TutorPage'));
const NotesPage = lazy(() => import('./pages/NotesPage'));
const CbtPage = lazy(() => import('./pages/CbtPage'));
const CoursesPage = lazy(() => import('./pages/CoursesPage'));
const SiwesPage = lazy(() => import('./pages/SiwesPage'));

const AboutPage = lazy(() => import('./pages/AboutPage').then((m) => ({ default: m.AboutPage })));
const ResourcesPage = lazy(() => import('./pages/ResourcesPage').then((m) => ({ default: m.ResourcesPage })));
const EventsPage = lazy(() => import('./pages/EventsPage').then((m) => ({ default: m.EventsPage })));
const BlogPage = lazy(() => import('./pages/BlogPage').then((m) => ({ default: m.BlogPage })));
const BlogDetailPage = lazy(() => import('./pages/BlogDetailPage').then((m) => ({ default: m.BlogDetailPage })));
const ContactPage = lazy(() => import('./pages/ContactPage').then((m) => ({ default: m.ContactPage })));
const AuthPage = lazy(() => import('./pages/AuthPage').then((m) => ({ default: m.AuthPage })));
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
const NotFoundPage = lazy(() => import('./pages/NotFoundPage').then((m) => ({ default: m.NotFoundPage })));

function PageLoader() {
  return (
    <div className="min-h-[60vh] flex items-center justify-center">
      <div className="w-7 h-7 rounded-full border-2 border-slate-300 dark:border-slate-700 border-t-[#E85D04] animate-spin" />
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
      <Navbar />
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
                <Route path="/" element={<HomePage />} />
                <Route path="/tutor" element={<TutorPage />} />
                <Route path="/notes" element={<NotesPage />} />
                <Route path="/cbt" element={<CbtPage />} />
                <Route path="/courses" element={<CoursesPage />} />
                <Route path="/siwes" element={<SiwesPage />} />

                <Route path="/about" element={<AboutPage />} />
                <Route path="/resources" element={<ResourcesPage />} />
                <Route path="/events" element={<EventsPage />} />
                <Route path="/blog" element={<BlogPage />} />
                <Route path="/blog/:slug" element={<BlogDetailPage />} />
                <Route path="/contact" element={<ContactPage />} />

                <Route path="/auth" element={<AuthPage />} />
                <Route path="/signup" element={<AuthPage />} />
                <Route path="/onboarding" element={<OnboardingPage />} />

                <Route path="/community" element={<CommunityFeedPage />} />
                <Route path="/community/post/:id" element={<PostDetailPage />} />
                <Route path="/community/rooms" element={<RoomsPage />} />
                <Route path="/community/rooms/:roomId" element={<RoomsPage />} />
                <Route path="/community/messages" element={<MessagesPage />} />
                <Route path="/community/notifications" element={<NotificationsPage />} />
                <Route path="/community/bookmarks" element={<BookmarksPage />} />
                <Route path="/community/invites" element={<InvitesPage />} />
                <Route path="/u/:username" element={<ProfilePage />} />

                <Route path="/admin" element={<AdminPage />} />
                <Route path="*" element={<NotFoundPage />} />
              </Routes>
            </Suspense>
          </motion.div>
        </AnimatePresence>
      </div>
      {!hideFooter && <Footer />}
      <MobileBottomNav />
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <ThemeProvider>
        <ToastProvider>
          <AuthProvider>
            <BrowserRouter>
              <SmoothScrollProvider>
                <CustomCursor />
                <OfflineIndicator />
                <AnimatedRoutes />
              </SmoothScrollProvider>
            </BrowserRouter>
          </AuthProvider>
        </ToastProvider>
      </ThemeProvider>
    </ErrorBoundary>
  );
}

import React, { useEffect, useState } from 'react';
import { Link, NavLink, useLocation } from 'react-router-dom';
import { AnimatePresence, motion } from 'framer-motion';
import { Bell, LogOut, Menu, Moon, Search, Settings, Shield, Sun, X } from 'lucide-react';
import { collection, onSnapshot, query, where } from 'firebase/firestore';
import { NigineLogo } from '../ui/NigineLogo';
import { Avatar } from '../ui/Avatar';
import { GlobalSearchModal } from './GlobalSearchModal';
import { useTheme } from '../../context/ThemeContext';
import { useAuth } from '../../context/AuthContext';
import { db } from '../../lib/firebase';
import { registerFirestoreListener } from '../../lib/sessionCleanup';

const NAV_LINKS = [
  { label: 'Tutor', to: '/tutor' },
  { label: 'Notes', to: '/notes' },
  { label: 'CBT', to: '/cbt' },
  { label: 'SIWES', to: '/siwes' },
  { label: 'GPA', to: '/gpa' },
  { label: 'Play', to: '/play' },
  { label: 'Community', to: '/community' },
];

const EXTRA_MOBILE_LINKS = [
  { label: 'Courses Catalog', to: '/courses' },
  { label: 'Calculators & Resources', to: '/resources' },
  { label: 'Campus Events', to: '/events' },
  { label: 'Field Notes & Blog', to: '/blog' },
  { label: 'About NIGINE', to: '/about' },
  { label: 'Contact & Help Desk', to: '/contact' },
  { label: 'My Help Tickets', to: '/tickets' },
];

export function Navbar() {
  const { theme, toggleTheme } = useTheme();
  const { authStatus, firebaseUser, profile, isAdmin, logout } = useAuth();
  const isSignedIn = authStatus === 'signedIn' && Boolean(firebaseUser);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [unreadCount, setUnreadCount] = useState(0);
  const { pathname } = useLocation();

  useEffect(() => {
    setMobileOpen(false);
  }, [pathname]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setSearchOpen((prev) => !prev);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  useEffect(() => {
    if (!isSignedIn || !firebaseUser) {
      setUnreadCount(0);
      return;
    }
    const q = query(
      collection(db, 'notifications'),
      where('recipientUid', '==', firebaseUser.uid),
      where('read', '==', false)
    );
    const unsub = registerFirestoreListener(
      onSnapshot(
        q,
        (snap) => setUnreadCount(snap.size),
        () => setUnreadCount(0)
      )
    );
    return unsub;
  }, [isSignedIn, firebaseUser]);

  return (
    <>
      <header className="sticky top-0 z-50 h-16 border-b border-slate-200/80 dark:border-slate-800/80 bg-[#F7F6F2]/90 dark:bg-[#0D1117]/90 backdrop-blur-md">
        <div className="max-w-7xl mx-auto h-full px-4 sm:px-6 lg:px-8 flex items-center justify-between gap-4">
          {/* Left: Clean Brand Lockup */}
          <Link to="/" className="shrink-0" aria-label="NIGINE home">
            <NigineLogo />
          </Link>

          {/* Center: 5 Primary Navigation Links */}
          <nav aria-label="Primary" className="hidden lg:flex items-center gap-7">
            {NAV_LINKS.map((link) => (
              <NavLink
                key={link.to}
                to={link.to}
                className={({ isActive }) =>
                  `text-sm font-medium whitespace-nowrap transition-colors ${
                    isActive
                      ? 'text-[#E85D04]'
                      : 'text-slate-700 dark:text-slate-300 hover:text-slate-950 dark:hover:text-white'
                  }`
                }
              >
                {link.label}
              </NavLink>
            ))}
          </nav>

          {/* Right: Search, Theme, Auth/Profile */}
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setSearchOpen(true)}
              aria-label="Search NIGINE"
              className="inline-flex items-center gap-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#151B23] px-2.5 py-1.5 text-xs text-slate-500 dark:text-slate-400 hover:border-slate-400 dark:hover:border-slate-600 transition-colors"
            >
              <Search className="w-4 h-4" />
              <span className="hidden sm:inline">Search</span>
              <kbd className="hidden md:inline font-mono text-[10px] px-1 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-500">
                ⌘K
              </kbd>
            </button>

            <button
              type="button"
              onClick={toggleTheme}
              aria-label={`Switch to ${theme === 'dark' ? 'light' : 'dark'} theme`}
              className="p-2 rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-slate-800 transition-colors"
            >
              {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>

            {isSignedIn && profile ? (
              <div className="hidden sm:flex items-center gap-2">
                {isAdmin && (
                  <Link
                    to="/admin"
                    aria-label="Admin console"
                    className="p-2 rounded-lg text-slate-600 dark:text-slate-300 hover:text-[#E85D04] hover:bg-slate-200/70 dark:hover:bg-slate-800 transition-colors"
                  >
                    <Shield className="w-4 h-4" />
                  </Link>
                )}
                <Link
                  to="/community/notifications"
                  aria-label={`Notifications${unreadCount ? ` (${unreadCount} unread)` : ''}`}
                  className="relative p-2 rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-slate-800 transition-colors"
                >
                  <Bell className="w-4 h-4" />
                  {unreadCount > 0 && (
                    <span className="absolute top-1 right-1 min-w-[16px] h-4 px-1 rounded-full bg-[#E85D04] text-[10px] font-mono font-bold text-white flex items-center justify-center">
                      {unreadCount > 9 ? '9+' : unreadCount}
                    </span>
                  )}
                </Link>
                <Link
                  to={`/u/${profile.username}`}
                  className="inline-flex items-center gap-2 pl-1 pr-2.5 py-1 rounded-lg hover:bg-slate-200/70 dark:hover:bg-slate-800 transition-colors"
                >
                  <Avatar src={profile.avatarUrl} name={profile.fullName} size="xs" />
                  <span className="text-xs font-medium text-slate-900 dark:text-slate-100 max-w-[100px] truncate">
                    @{profile.username}
                  </span>
                </Link>
                <Link
                  to="/settings"
                  aria-label="Profile settings"
                  title="Profile settings"
                  className="p-2 rounded-lg text-slate-600 dark:text-slate-300 hover:text-[#E85D04] hover:bg-slate-200/70 dark:hover:bg-slate-800 transition-colors"
                >
                  <Settings className="w-4 h-4" />
                </Link>
              </div>
            ) : isSignedIn && firebaseUser ? (
              <div className="hidden sm:flex items-center gap-2">
                <Link
                  to="/onboarding"
                  className="inline-flex items-center rounded-lg border border-slate-300 dark:border-slate-700 px-3 py-2 text-xs font-semibold text-slate-800 dark:text-slate-200 hover:border-[#E85D04] transition-colors whitespace-nowrap"
                >
                  Continue setup
                </Link>
                <button
                  type="button"
                  onClick={() => void logout({ redirectTo: '/login' })}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-rose-300 dark:border-rose-800 px-3 py-2 text-xs font-semibold text-rose-600 dark:text-rose-400 hover:bg-rose-500/10 transition-colors whitespace-nowrap"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  Log out
                </button>
              </div>
            ) : (
              <div className="hidden sm:flex items-center gap-2">
                <Link
                  to="/login"
                  className="inline-flex items-center rounded-lg border border-slate-300 dark:border-slate-700 px-3 py-2 text-xs font-semibold text-slate-800 dark:text-slate-200 hover:border-[#E85D04] transition-colors whitespace-nowrap"
                >
                  Sign in
                </Link>
                <Link
                  to="/signup"
                  className="inline-flex items-center rounded-lg bg-[#E85D04] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#d15203] transition-colors whitespace-nowrap"
                >
                  Join Community
                </Link>
              </div>
            )}

            <button
              type="button"
              onClick={() => setMobileOpen((prev) => !prev)}
              aria-label={mobileOpen ? 'Close navigation menu' : 'Open navigation menu'}
              aria-expanded={mobileOpen}
              className="lg:hidden p-2 rounded-lg text-slate-700 dark:text-slate-200 hover:bg-slate-200/70 dark:hover:bg-slate-800 transition-colors"
            >
              {mobileOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
            </button>
          </div>
        </div>
      </header>

      {/* Morphing Mobile Drawer */}
      <AnimatePresence>
        {mobileOpen && (
          <motion.div
            initial={{ opacity: 0, y: -12 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -12 }}
            transition={{ duration: 0.2 }}
            className="lg:hidden fixed inset-x-0 top-16 z-40 max-h-[calc(100dvh-4rem)] overflow-y-auto border-b border-slate-200 dark:border-slate-800 bg-[#F7F6F2] dark:bg-[#0D1117] px-4 sm:px-5 py-5 pb-8 shadow-xl"
          >
            <nav aria-label="Mobile navigation" className="flex flex-col gap-1">
              {[...NAV_LINKS, ...EXTRA_MOBILE_LINKS].map((item) => (
                <NavLink
                  key={item.to}
                  to={item.to}
                  className={({ isActive }) =>
                    `px-3 py-2.5 rounded-lg text-sm font-display font-semibold transition-colors ${
                      isActive
                        ? 'bg-[#E85D04]/10 text-[#E85D04]'
                        : 'text-slate-900 dark:text-slate-100 hover:bg-slate-200/60 dark:hover:bg-slate-800/70'
                    }`
                  }
                >
                  {item.label}
                </NavLink>
              ))}
              {isSignedIn && profile && (
                <NavLink
                  to="/settings"
                  className={({ isActive }) =>
                    `px-3 py-2.5 rounded-lg text-sm font-display font-semibold transition-colors ${
                      isActive
                        ? 'bg-[#E85D04]/10 text-[#E85D04]'
                        : 'text-slate-900 dark:text-slate-100 hover:bg-slate-200/60 dark:hover:bg-slate-800/70'
                    }`
                  }
                >
                  Profile Settings
                </NavLink>
              )}
              {isAdmin && (
                <NavLink
                  to="/admin"
                  className="px-3 py-2.5 rounded-lg text-sm font-display font-semibold text-slate-900 dark:text-slate-100 hover:bg-slate-200/60 dark:hover:bg-slate-800/70"
                >
                  Admin Console
                </NavLink>
              )}
              <div className="pt-4 mt-2 border-t border-slate-200 dark:border-slate-800 flex items-center gap-2.5">
                {isSignedIn && profile ? (
                  <>
                    <Link
                      to={`/u/${profile.username}`}
                      className="flex-1 min-w-0 inline-flex items-center gap-2.5 rounded-lg border border-slate-200 dark:border-slate-800 px-3 py-2.5 text-sm font-medium text-slate-900 dark:text-white"
                    >
                      <Avatar src={profile.avatarUrl} name={profile.fullName} size="xs" />
                      <span className="truncate">@{profile.username}</span>
                    </Link>
                    <Link
                      to="/settings"
                      aria-label="Profile settings"
                      className="shrink-0 p-2.5 rounded-lg border border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-200 hover:text-[#E85D04]"
                    >
                      <Settings className="w-5 h-5" />
                    </Link>
                    <Link
                      to="/community/notifications"
                      className="relative shrink-0 p-2.5 rounded-lg border border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-200"
                    >
                      <Bell className="w-5 h-5" />
                      {unreadCount > 0 && (
                        <span className="absolute -top-1 -right-1 w-4 h-4 rounded-full bg-[#E85D04] text-[10px] text-white flex items-center justify-center font-mono">
                          {unreadCount}
                        </span>
                      )}
                    </Link>
                  </>
                ) : isSignedIn && firebaseUser ? (
                  <div className="w-full grid grid-cols-2 gap-2.5">
                    <Link
                      to="/onboarding"
                      className="text-center rounded-lg border border-slate-300 dark:border-slate-700 px-4 py-3 text-sm font-semibold text-slate-900 dark:text-slate-100"
                    >
                      Continue setup
                    </Link>
                    <button
                      type="button"
                      onClick={() => void logout({ redirectTo: '/login' })}
                      className="text-center rounded-lg border border-rose-300 dark:border-rose-800 px-4 py-3 text-sm font-semibold text-rose-600 dark:text-rose-400"
                    >
                      Log out
                    </button>
                  </div>
                ) : (
                  <div className="w-full grid grid-cols-2 gap-2.5">
                    <Link
                      to="/login"
                      className="text-center rounded-lg border border-slate-300 dark:border-slate-700 px-4 py-3 text-sm font-semibold text-slate-900 dark:text-slate-100"
                    >
                      Sign in
                    </Link>
                    <Link
                      to="/signup"
                      className="text-center rounded-lg bg-[#E85D04] px-4 py-3 text-sm font-semibold text-white"
                    >
                      Join Community
                    </Link>
                  </div>
                )}
              </div>
            </nav>
          </motion.div>
        )}
      </AnimatePresence>

      <GlobalSearchModal open={searchOpen} onClose={() => setSearchOpen(false)} />
    </>
  );
}

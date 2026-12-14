import React, { useEffect, useState } from 'react';
import { Link, NavLink, useLocation, useNavigate } from 'react-router-dom';
import {
  BadgeCheck,
  Bell,
  Bookmark,
  Hash,
  Home,
  Mail,
  QrCode,
  Search,
  Settings,
  User,
} from 'lucide-react';
import { collection, deleteDoc, doc, getDocs, increment, limit, onSnapshot, query, setDoc, updateDoc, where } from 'firebase/firestore';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { db } from '../../lib/firebase';
import { SEED_PROFILES } from '../../data/seedData';
import { StudentProfile } from '../../types';
import { Avatar } from '../ui/Avatar';

const TRENDING_TAGS = ['solarng', 'siwes', 'futa', 'unilag', 'embeddedng', 'civilng', 'swep'];

interface CommunityShellProps {
  children: React.ReactNode;
  onSearchSubmit?: (q: string) => void;
  onTagSelect?: (tag: string) => void;
}

export function CommunityShell({ children, onSearchSubmit, onTagSelect }: CommunityShellProps) {
  const { firebaseUser, profile, requireVerifiedEmail } = useAuth();
  const { toast } = useToast();
  const navigate = useNavigate();
  const location = useLocation();
  const [searchText, setSearchText] = useState('');
  const [suggestions, setSuggestions] = useState<StudentProfile[]>(SEED_PROFILES.slice(0, 4));
  const [followingIds, setFollowingIds] = useState<Set<string>>(new Set());
  const [unreadDmCount, setUnreadDmCount] = useState(0);

  useEffect(() => {
    const load = async () => {
      try {
        const snap = await getDocs(
          query(collection(db, 'profiles'), where('isNigerianStudent', '==', true), limit(15))
        );
        const live = snap.docs
          .map((d) => d.data() as StudentProfile)
          .filter((p) => p.uid !== firebaseUser?.uid);
        const merged = [...live, ...SEED_PROFILES.filter((s) => !live.some((l) => l.username === s.username))];
        // Prioritize same university or discipline
        merged.sort((a, b) => {
          const score = (p: StudentProfile) =>
            (profile && p.university === profile.university ? 2 : 0) +
            (profile && p.discipline === profile.discipline ? 1 : 0);
          return score(b) - score(a);
        });
        setSuggestions(merged.slice(0, 4));
      } catch {
        setSuggestions(SEED_PROFILES.slice(0, 4));
      }
    };
    void load();
  }, [firebaseUser?.uid, profile]);

  useEffect(() => {
    if (!firebaseUser) {
      setUnreadDmCount(0);
      return;
    }
    getDocs(query(collection(db, 'follows'), where('followerUid', '==', firebaseUser.uid)))
      .then((snap) => setFollowingIds(new Set(snap.docs.map((d) => d.data().followingUid as string))))
      .catch(() => {});

    const unsub = onSnapshot(
      query(
        collection(db, 'conversations'),
        where('participants', 'array-contains', firebaseUser.uid),
        limit(40)
      ),
      (snap) => {
        let total = 0;
        snap.docs.forEach((d) => {
          const unreadMap = d.data()?.unreadCounts as Record<string, number> | undefined;
          const val = unreadMap?.[firebaseUser.uid];
          if (typeof val === 'number' && val > 0) total += val;
        });
        setUnreadDmCount(total);
      },
      () => {
        // ignore listener errors outside MessagesPage
      }
    );
    return () => unsub();
  }, [firebaseUser]);

  const handleFollowToggle = async (target: StudentProfile) => {
    if (!firebaseUser || !profile) {
      toast('Sign in to follow Nigerian engineering peers.', 'info');
      navigate('/login');
      return;
    }
    if (!requireVerifiedEmail('follow students')) return;
    const isFollowing = followingIds.has(target.uid);
    const nextSet = new Set(followingIds);
    if (isFollowing) nextSet.delete(target.uid);
    else nextSet.add(target.uid);
    setFollowingIds(nextSet);

    if (target.uid.startsWith('seed_')) {
      toast(isFollowing ? `Unfollowed @${target.username}` : `Following @${target.username}`, 'info');
      return;
    }

    const edgeId = `${firebaseUser.uid}_${target.uid}`;
    const now = new Date().toISOString();
    try {
      if (isFollowing) {
        await deleteDoc(doc(db, 'follows', edgeId));
        await updateDoc(doc(db, 'profiles', target.uid), { followersCount: increment(-1), updatedAt: now });
        await updateDoc(doc(db, 'profiles', firebaseUser.uid), { followingCount: increment(-1), updatedAt: now });
      } else {
        await setDoc(doc(db, 'follows', edgeId), {
          followerUid: firebaseUser.uid,
          followingUid: target.uid,
          createdAt: now,
        });
        await updateDoc(doc(db, 'profiles', target.uid), { followersCount: increment(1), updatedAt: now });
        await updateDoc(doc(db, 'profiles', firebaseUser.uid), { followingCount: increment(1), updatedAt: now });
        await setDoc(doc(db, 'notifications', `fol_${edgeId}`), {
          recipientUid: target.uid,
          actorUid: firebaseUser.uid,
          actorName: profile.fullName,
          actorUsername: profile.username,
          type: 'follow',
          preview: 'started following you',
          read: false,
          createdAt: now,
        });
      }
    } catch {
      toast('Could not update follow status.', 'error');
    }
  };

  const searchParams = new URLSearchParams(location.search);
  const currentPathLower = location.pathname.toLowerCase();
  const ownProfilePathLower = profile ? `/u/${profile.username.toLowerCase()}` : '';
  const isSettingsTabActive =
    Boolean(profile) &&
    (currentPathLower === '/settings' ||
      (currentPathLower === ownProfilePathLower && searchParams.get('tab') === 'settings'));
  const isOwnProfileTabActive =
    Boolean(profile) &&
    currentPathLower === ownProfilePathLower &&
    searchParams.get('tab') !== 'settings';

  const sidebarItems: Array<{
    label: string;
    to: string;
    icon: typeof Home;
    end?: boolean;
    activeOverride?: boolean;
  }> = [
    { label: 'Feed', to: '/community', icon: Home, end: true },
    { label: 'Rooms', to: '/community/rooms', icon: Hash },
    { label: 'Messages', to: '/community/messages', icon: Mail },
    { label: 'Notifications', to: '/community/notifications', icon: Bell },
    { label: 'Bookmarks', to: '/community/bookmarks', icon: Bookmark },
    { label: 'QR Invites', to: '/community/invites', icon: QrCode },
    ...(profile
      ? [
          {
            label: 'Profile',
            to: `/u/${profile.username}`,
            icon: User,
            activeOverride: isOwnProfileTabActive,
          },
          {
            label: 'Profile Settings',
            to: '/settings',
            icon: Settings,
            activeOverride: isSettingsTabActive,
          },
        ]
      : []),
  ];

  return (
    <div className="max-w-7xl mx-auto px-0 sm:px-4 lg:px-8 pb-24 lg:pb-10">
      {/* Mobile Sub-Navigation Strip */}
      <div className="lg:hidden sticky top-16 z-30 flex items-center gap-1 overflow-x-auto border-b border-slate-200 dark:border-slate-800 bg-[#F7F6F2]/95 dark:bg-[#0D1117]/95 backdrop-blur-md px-3 py-2">
        {sidebarItems.map((item) => {
          const Icon = item.icon;
          return (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.end}
              className={({ isActive }) => {
                const active = item.activeOverride !== undefined ? item.activeOverride : isActive;
                return `inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 transition-colors ${
                  active
                    ? 'bg-[#E85D04] text-white'
                    : 'text-slate-600 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-slate-800'
                }`;
              }}
            >
              <Icon className="w-3.5 h-3.5" />
              <span>{item.label}</span>
              {item.to === '/community/messages' && unreadDmCount > 0 && (
                <span className="ml-0.5 rounded-full bg-emerald-600 text-white px-1.5 py-0.5 text-[10px] font-mono leading-none">
                  {unreadDmCount > 99 ? '99+' : unreadDmCount}
                </span>
              )}
            </NavLink>
          );
        })}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-0 lg:gap-7">
        {/* Left Community Rail */}
        <aside className="hidden lg:block lg:col-span-3 pt-6">
          <div className="sticky top-22 space-y-1.5">
            {sidebarItems.map((item) => {
              const Icon = item.icon;
              return (
                <NavLink
                  key={item.to}
                  to={item.to}
                  end={item.end}
                  className={({ isActive }) => {
                    const active = item.activeOverride !== undefined ? item.activeOverride : isActive;
                    return `flex items-center gap-3 px-4 py-3 rounded-xl text-sm font-semibold transition-colors ${
                      active
                        ? 'bg-[#E85D04] text-white'
                        : 'text-slate-700 dark:text-slate-300 hover:bg-slate-200/60 dark:hover:bg-[#151B23]'
                    }`;
                  }}
                >
                  <Icon className="w-4 h-4" />
                  <span className="flex-1">{item.label}</span>
                  {item.to === '/community/messages' && unreadDmCount > 0 && (
                    <span className="rounded-full bg-emerald-600 text-white px-2 py-0.5 text-[10px] font-mono font-bold leading-none">
                      {unreadDmCount > 99 ? '99+' : unreadDmCount}
                    </span>
                  )}
                </NavLink>
              );
            })}

            {!firebaseUser && (
              <div className="mt-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#151B23] p-4 space-y-3">
                <p className="font-display font-bold text-sm text-slate-950 dark:text-white">
                  Join the student network
                </p>
                <p className="text-xs text-slate-600 dark:text-slate-400">
                  Post lab builds, give stars, join university rooms, and message course mates.
                </p>
                <div className="grid grid-cols-2 gap-2">
                  <Link
                    to="/login"
                    className="block text-center rounded-lg border border-slate-300 dark:border-slate-700 px-3 py-2 text-xs font-semibold text-slate-800 dark:text-slate-200 hover:border-[#E85D04]"
                  >
                    Sign In
                  </Link>
                  <Link
                    to="/signup"
                    className="block text-center rounded-lg bg-[#E85D04] px-3 py-2 text-xs font-semibold text-white hover:bg-[#d15203]"
                  >
                    Sign Up
                  </Link>
                </div>
              </div>
            )}
          </div>
        </aside>

        {/* Center Stream */}
        <main className="lg:col-span-6 min-w-0 border-x border-slate-200/80 dark:border-slate-800/80 bg-white dark:bg-[#10151D] min-h-[76vh]">
          {children}
        </main>

        {/* Right Discovery Rail */}
        <aside className="hidden lg:block lg:col-span-3 pt-6 space-y-6">
          <div className="sticky top-22 space-y-6">
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (onSearchSubmit) onSearchSubmit(searchText);
                else navigate(`/community?q=${encodeURIComponent(searchText)}`);
              }}
              className="relative"
            >
              <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="search"
                value={searchText}
                onChange={(e) => {
                  setSearchText(e.target.value);
                  onSearchSubmit?.(e.target.value);
                }}
                placeholder="Search posts, #tags, people..."
                className="w-full rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#151B23] pl-10 pr-3 py-2.5 text-xs"
              />
            </form>

            {/* Trending Hashtags */}
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#151B23] p-4 space-y-3">
              <h2 className="font-display font-bold text-sm text-slate-950 dark:text-white">
                Trending Across Campuses
              </h2>
              <div className="space-y-1.5">
                {TRENDING_TAGS.map((tag) => (
                  <button
                    key={tag}
                    type="button"
                    onClick={() => {
                      if (onTagSelect) onTagSelect(tag);
                      else navigate(`/community?tag=${tag}`);
                    }}
                    className="w-full flex items-center justify-between px-2 py-1.5 rounded-lg text-left text-xs hover:bg-slate-100 dark:hover:bg-slate-800/70 transition-colors"
                  >
                    <span className="font-mono font-semibold text-[#E85D04]">#{tag}</span>
                    <span className="text-[11px] text-slate-400">Active</span>
                  </button>
                ))}
              </div>
            </div>

            {/* Suggested Nigerian Peers */}
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#151B23] p-4 space-y-3.5">
              <h2 className="font-display font-bold text-sm text-slate-950 dark:text-white">
                Suggested Peers
              </h2>
              <div className="space-y-3">
                {suggestions.map((peer) => {
                  const isFollowing = followingIds.has(peer.uid);
                  return (
                    <div key={peer.uid} className="flex items-center justify-between gap-2">
                      <Link to={`/u/${peer.username}`} className="flex items-center gap-2.5 min-w-0">
                        <Avatar src={peer.avatarUrl} name={peer.fullName} size="sm" />
                        <div className="min-w-0">
                          <p className="text-xs font-semibold text-slate-950 dark:text-white truncate inline-flex items-center gap-1">
                            {peer.fullName}
                            {peer.verifiedStudent && <BadgeCheck className="w-3.5 h-3.5 text-emerald-500 shrink-0" />}
                          </p>
                          <p className="text-[11px] font-mono text-slate-500 truncate">
                            {peer.universityShort} · {peer.level}
                          </p>
                        </div>
                      </Link>
                      <button
                        type="button"
                        onClick={() => void handleFollowToggle(peer)}
                        className={`shrink-0 rounded-lg px-2.5 py-1 text-[11px] font-semibold transition-colors ${
                          isFollowing
                            ? 'border border-slate-300 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                            : 'bg-[#0D1117] dark:bg-white text-white dark:text-slate-950 hover:bg-[#E85D04] dark:hover:bg-[#E85D04] dark:hover:text-white'
                        }`}
                      >
                        {isFollowing ? 'Following' : 'Follow'}
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </aside>
      </div>
    </div>
  );
}

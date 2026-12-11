import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  User,
  createUserWithEmailAndPassword,
  onAuthStateChanged,
  onIdTokenChanged,
  reload,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  updateProfile as firebaseUpdateProfile,
} from 'firebase/auth';
import {
  doc,
  getDoc,
  increment,
  onSnapshot,
  runTransaction,
  setDoc,
  updateDoc,
  arrayUnion,
  arrayRemove,
} from 'firebase/firestore';
import { ADMIN_EMAIL, auth, db, googleProvider } from '../lib/firebase';
import { EngineeringLevel, StudentProfile, UserPrivate } from '../types';
import { NIGERIAN_INSTITUTIONS } from '../data/universities';
import { friendlyFirestoreError } from '../lib/firestoreErrors';
import {
  SESSION_EXPIRED_EVENT,
  clearAllUserClientStorage,
  registerFirestoreListener,
  unsubscribeAllFirestoreListeners,
} from '../lib/sessionCleanup';

export type AuthStatus = 'loading' | 'signedIn' | 'signedOut';

interface OnboardingPayload {
  fullName: string;
  username: string;
  university: string;
  discipline: string;
  level: EngineeringLevel;
  bio: string;
  referredBy?: string;
  verificationMethod?: 'none' | 'school_email' | 'student_id';
  schoolEmail?: string;
  idPhotoUrl?: string;
}

interface AuthContextValue {
  authStatus: AuthStatus;
  firebaseUser: User | null;
  userPrivate: UserPrivate | null;
  profile: StudentProfile | null;
  loading: boolean;
  isAdmin: boolean;
  isEmailVerified: boolean;
  needsOnboarding: boolean;
  sessionMessage: string;
  clearSessionMessage: () => void;
  signUpWithEmail: (email: string, password: string) => Promise<void>;
  signInWithEmail: (email: string, password: string) => Promise<void>;
  signInWithGoogle: () => Promise<void>;
  resetPassword: (email: string) => Promise<void>;
  resendVerificationEmail: () => Promise<void>;
  refreshVerificationStatus: () => Promise<boolean>;
  logout: (options?: { reason?: string; redirectTo?: string }) => Promise<void>;
  checkUsernameAvailable: (username: string) => Promise<boolean>;
  completeOnboarding: (payload: OnboardingPayload) => Promise<void>;
  updateMyProfile: (updates: Partial<StudentProfile>) => Promise<void>;
  toggleBookmark: (postId: string) => Promise<boolean>;
  toggleRsvp: (eventId: string) => Promise<boolean>;
  toggleBlockUser: (targetUid: string) => Promise<void>;
  toggleMuteUser: (targetUid: string) => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

const EXPIRED_TOKEN_CODES = new Set([
  'auth/user-token-expired',
  'auth/invalid-user-token',
  'auth/user-disabled',
  'auth/id-token-revoked',
  'auth/user-not-found',
]);

function buildDefaultPrivateDoc(user: User, onboarded: boolean): UserPrivate {
  const now = new Date().toISOString();
  const isBootstrapAdmin =
    Boolean(user.emailVerified) && user.email?.toLowerCase() === ADMIN_EMAIL;
  return {
    uid: user.uid,
    email: user.email || '',
    role: isBootstrapAdmin ? 'admin' : 'student',
    referredBy: '',
    verificationStatus: 'none',
    blockedUids: [],
    mutedUids: [],
    bookmarkedPostIds: [],
    rsvpEventIds: [],
    onboarded,
    createdAt: now,
    updatedAt: now,
  };
}

function buildFallbackUsername(user: User): string {
  const base = (user.email?.split('@')[0] || user.displayName || 'eng')
    .toLowerCase()
    .replace(/[^a-z0-9_]/g, '')
    .slice(0, 18);
  const suffix = user.uid.toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 6);
  const candidate = `${base.length >= 3 ? base : 'eng'}_${suffix}`;
  return candidate.slice(0, 30);
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const navigate = useNavigate();

  const [authStatus, setAuthStatus] = useState<AuthStatus>('loading');
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [userPrivate, setUserPrivate] = useState<UserPrivate | null>(null);
  const [profile, setProfile] = useState<StudentProfile | null>(null);
  const [sessionMessage, setSessionMessage] = useState('');

  const ensuredUidRef = useRef<string | null>(null);
  const loggingOutRef = useRef(false);
  const docUnsubsRef = useRef<Array<() => void>>([]);

  const clearSessionMessage = useCallback(() => {
    setSessionMessage('');
  }, []);

  const stopInternalDocListeners = useCallback(() => {
    const list = docUnsubsRef.current;
    docUnsubsRef.current = [];
    for (const unsub of list) {
      try {
        unsub();
      } catch {
        // ignore
      }
    }
  }, []);

  /**
   * Complete, atomic logout:
   * 1. Unsubscribe every active Firestore listener (avoiding permission errors on sign-out)
   * 2. Clear React user & profile state immediately (zero stale cached user data)
   * 3. Call Firebase signOut(auth)
   * 4. Wipe user-scoped localStorage, sessionStorage, and IndexedDB caches
   * 5. Navigate to /login with { replace: true } so Back cannot reopen private pages
   */
  const logout = useCallback(
    async (options?: { reason?: string; redirectTo?: string }) => {
      if (loggingOutRef.current) return;
      loggingOutRef.current = true;
      try {
        stopInternalDocListeners();
        unsubscribeAllFirestoreListeners();

        ensuredUidRef.current = null;
        setFirebaseUser(null);
        setUserPrivate(null);
        setProfile(null);
        setAuthStatus('signedOut');

        if (options?.reason) {
          setSessionMessage(options.reason);
        } else {
          setSessionMessage('');
        }

        try {
          await signOut(auth);
        } catch (err) {
          console.error('[AuthContext] Firebase signOut error:', err);
        }

        await clearAllUserClientStorage();

        const target = options?.redirectTo || '/login';
        navigate(target, { replace: true });
      } finally {
        loggingOutRef.current = false;
      }
    },
    [navigate, stopInternalDocListeners]
  );

  // Listen for session-expired events raised by API / Storage / token verification
  useEffect(() => {
    const onExpired = (event: Event) => {
      const detail = (event as CustomEvent<{ reason?: string }>).detail;
      void logout({
        reason: detail?.reason || 'Your session expired. Please sign in again.',
        redirectTo: '/login',
      });
    };
    window.addEventListener(SESSION_EXPIRED_EVENT, onExpired);
    return () => window.removeEventListener(SESSION_EXPIRED_EVENT, onExpired);
  }, [logout]);

  // Live Firebase Auth state (single source of truth; never hydrate from localStorage)
  useEffect(() => {
    let active = true;

    const unsubAuth = onAuthStateChanged(auth, async (user) => {
      if (!active) return;

      if (!user) {
        stopInternalDocListeners();
        unsubscribeAllFirestoreListeners();
        ensuredUidRef.current = null;
        setFirebaseUser(null);
        setUserPrivate(null);
        setProfile(null);
        setAuthStatus('signedOut');
        return;
      }

      // Verify live token is still valid (catches revoked / expired / disabled sessions on reload)
      setAuthStatus('loading');
      try {
        await user.getIdToken();
      } catch (err: unknown) {
        const code = (err as { code?: string })?.code || '';
        console.error('[AuthContext] Session token validation failed:', code, err);
        if (EXPIRED_TOKEN_CODES.has(code)) {
          await logout({
            reason: 'Your session expired. Please sign in again.',
            redirectTo: '/login',
          });
          return;
        }
      }

      if (!active) return;
      setFirebaseUser(user);
    });

    // Also monitor ID token refreshes for mid-session expiry / revocation
    const unsubToken = onIdTokenChanged(auth, async (user) => {
      if (!active || !user || loggingOutRef.current) return;
      try {
        await user.getIdToken();
      } catch (err: unknown) {
        const code = (err as { code?: string })?.code || '';
        if (EXPIRED_TOKEN_CODES.has(code)) {
          console.error('[AuthContext] ID token expired/revoked:', code, err);
          await logout({
            reason: 'Your session expired. Please sign in again.',
            redirectTo: '/login',
          });
        }
      }
    });

    return () => {
      active = false;
      unsubAuth();
      unsubToken();
    };
  }, [logout, stopInternalDocListeners]);

  // Only read/write Firestore AFTER live Firebase authentication succeeds
  useEffect(() => {
    if (!firebaseUser) return;

    let cancelled = false;
    let privLoaded = false;
    let profLoaded = false;
    let latestPriv: UserPrivate | null = null;
    let latestProf: StudentProfile | null = null;

    const ensureMissingDocsAfterLogin = async () => {
      if (cancelled || !privLoaded || !profLoaded) return;
      if (ensuredUidRef.current === firebaseUser.uid) {
        setAuthStatus('signedIn');
        return;
      }
      ensuredUidRef.current = firebaseUser.uid;

      try {
        if (!latestPriv) {
          const defaultPriv = buildDefaultPrivateDoc(firebaseUser, Boolean(latestProf));
          await setDoc(doc(db, 'users', firebaseUser.uid), defaultPriv);
          latestPriv = defaultPriv;
          if (!cancelled) setUserPrivate(defaultPriv);
        }

        if (latestPriv.onboarded && !latestProf) {
          const fallbackHandle = buildFallbackUsername(firebaseUser);
          const now = new Date().toISOString();
          const role = latestPriv.role || 'student';
          const repairedProfile: StudentProfile = {
            uid: firebaseUser.uid,
            fullName: (firebaseUser.displayName || 'Engineering Student').trim().slice(0, 80),
            username: fallbackHandle,
            university: 'University of Lagos (UNILAG)',
            universityShort: 'UNILAG',
            discipline: 'General Engineering',
            level: '200L',
            bio: '',
            website: '',
            avatarUrl: firebaseUser.photoURL || '',
            bannerUrl: '',
            isNigerianStudent: true,
            verifiedStudent: false,
            starsReceived: 0,
            referralsCount: 0,
            followersCount: 0,
            followingCount: 0,
            role,
            joinedAt: now,
            updatedAt: now,
          };

          await runTransaction(db, async (tx) => {
            const unameRef = doc(db, 'usernames', fallbackHandle);
            const unameSnap = await tx.get(unameRef);
            if (!unameSnap.exists()) {
              tx.set(unameRef, {
                uid: firebaseUser.uid,
                username: fallbackHandle,
                createdAt: now,
              });
            }
            tx.set(doc(db, 'profiles', firebaseUser.uid), repairedProfile);
          });

          if (!cancelled) setProfile(repairedProfile);
        }
      } catch (err) {
        console.error('[AuthContext] Auto-create missing user docs after login failed:', err);
      } finally {
        if (!cancelled) setAuthStatus('signedIn');
      }
    };

    const finishIfReady = () => {
      if (privLoaded && profLoaded) {
        void ensureMissingDocsAfterLogin();
      }
    };

    const unsubPrivate = registerFirestoreListener(
      onSnapshot(
        doc(db, 'users', firebaseUser.uid),
        (snap) => {
          if (cancelled) return;
          latestPriv = snap.exists() ? (snap.data() as UserPrivate) : null;
          setUserPrivate(latestPriv);
          privLoaded = true;
          finishIfReady();
        },
        (err) => {
          if (cancelled) return;
          console.error('[AuthContext] users/{uid} listener error:', (err as { code?: string })?.code, err);
          privLoaded = true;
          finishIfReady();
        }
      )
    );

    const unsubProfile = registerFirestoreListener(
      onSnapshot(
        doc(db, 'profiles', firebaseUser.uid),
        (snap) => {
          if (cancelled) return;
          latestProf = snap.exists() ? (snap.data() as StudentProfile) : null;
          setProfile(latestProf);
          profLoaded = true;
          finishIfReady();
        },
        (err) => {
          if (cancelled) return;
          console.error('[AuthContext] profiles/{uid} listener error:', (err as { code?: string })?.code, err);
          profLoaded = true;
          finishIfReady();
        }
      )
    );

    docUnsubsRef.current = [unsubPrivate, unsubProfile];

    return () => {
      cancelled = true;
      unsubPrivate();
      unsubProfile();
      docUnsubsRef.current = [];
    };
  }, [firebaseUser]);

  const loading = authStatus === 'loading';
  const isEmailVerified = Boolean(firebaseUser?.emailVerified);
  const isAdmin = Boolean(
    authStatus === 'signedIn' &&
      firebaseUser &&
      ((isEmailVerified && firebaseUser.email?.toLowerCase() === ADMIN_EMAIL) ||
        userPrivate?.role === 'admin')
  );
  const needsOnboarding = Boolean(authStatus === 'signedIn' && firebaseUser && !profile);

  const signUpWithEmail = useCallback(async (email: string, password: string) => {
    setSessionMessage('');
    const cred = await createUserWithEmailAndPassword(auth, email.trim(), password);
    sendEmailVerification(cred.user).catch((err) => {
      console.error('[AuthContext] Verification email warning:', (err as { code?: string })?.code, err);
    });
  }, []);

  const signInWithEmail = useCallback(async (email: string, password: string) => {
    setSessionMessage('');
    await signInWithEmailAndPassword(auth, email.trim(), password);
  }, []);

  const signInWithGoogle = useCallback(async () => {
    setSessionMessage('');
    await signInWithPopup(auth, googleProvider);
  }, []);

  const resetPassword = useCallback(async (email: string) => {
    await sendPasswordResetEmail(auth, email.trim());
  }, []);

  const resendVerificationEmail = useCallback(async () => {
    if (!auth.currentUser) throw new Error('No active account');
    await sendEmailVerification(auth.currentUser);
  }, []);

  const refreshVerificationStatus = useCallback(async () => {
    if (!auth.currentUser) return false;
    await reload(auth.currentUser);
    const refreshed = auth.currentUser;
    if (refreshed.emailVerified) {
      await refreshed.getIdToken(true);
      setFirebaseUser({ ...refreshed } as User);
      return true;
    }
    return false;
  }, []);

  const checkUsernameAvailable = useCallback(async (raw: string) => {
    const clean = raw.trim().toLowerCase();
    if (!/^[a-z0-9_]{3,30}$/.test(clean)) return false;
    try {
      const snap = await getDoc(doc(db, 'usernames', clean));
      if (!snap.exists()) return true;
      return snap.data()?.uid === auth.currentUser?.uid;
    } catch (err) {
      console.error('[AuthContext] Username check error:', (err as { code?: string })?.code, err);
      return false;
    }
  }, []);

  const completeOnboarding = useCallback(async (payload: OnboardingPayload) => {
    const user = auth.currentUser;
    if (!user) throw new Error('Sign in required');

    const cleanUsername = payload.username.trim().toLowerCase();
    if (!/^[a-z0-9_]{3,30}$/.test(cleanUsername)) {
      throw new Error('Username must be 3–30 lowercase letters, numbers, or underscores.');
    }

    const now = new Date().toISOString();
    const inst = NIGERIAN_INSTITUTIONS.find((i) => i.name === payload.university);
    const isBootstrapAdmin =
      Boolean(user.emailVerified) && user.email?.toLowerCase() === ADMIN_EMAIL;
    const role: 'student' | 'admin' = isBootstrapAdmin ? 'admin' : 'student';

    const privateDoc: UserPrivate = {
      uid: user.uid,
      email: user.email || '',
      role,
      referredBy: payload.referredBy?.trim().toLowerCase() || '',
      verificationStatus:
        payload.verificationMethod && payload.verificationMethod !== 'none' ? 'pending' : 'none',
      blockedUids: [],
      mutedUids: [],
      bookmarkedPostIds: [],
      rsvpEventIds: [],
      onboarded: true,
      createdAt: now,
      updatedAt: now,
    };

    const profileDoc: StudentProfile = {
      uid: user.uid,
      fullName: payload.fullName.trim().slice(0, 80),
      username: cleanUsername,
      university: payload.university,
      universityShort: inst?.short || payload.university.slice(0, 14),
      discipline: payload.discipline,
      level: payload.level,
      bio: payload.bio.trim().slice(0, 240),
      website: '',
      avatarUrl: user.photoURL || '',
      bannerUrl: '',
      isNigerianStudent: true,
      verifiedStudent: false,
      starsReceived: 0,
      referralsCount: 0,
      followersCount: 0,
      followingCount: 0,
      role,
      joinedAt: now,
      updatedAt: now,
    };

    try {
      await runTransaction(db, async (tx) => {
        const usernameRef = doc(db, 'usernames', cleanUsername);
        const userRef = doc(db, 'users', user.uid);
        const profileRef = doc(db, 'profiles', user.uid);

        const [existingClaim, existingUser] = await Promise.all([
          tx.get(usernameRef),
          tx.get(userRef),
        ]);

        if (existingClaim.exists() && existingClaim.data().uid !== user.uid) {
          throw new Error('That username is taken. Try another one.');
        }

        if (!existingClaim.exists()) {
          tx.set(usernameRef, {
            uid: user.uid,
            username: cleanUsername,
            createdAt: now,
          });
        }

        if (existingUser.exists()) {
          tx.update(userRef, {
            referredBy: privateDoc.referredBy,
            verificationStatus: privateDoc.verificationStatus,
            onboarded: true,
            updatedAt: now,
          });
        } else {
          tx.set(userRef, privateDoc);
        }

        tx.set(profileRef, profileDoc);
      });
    } catch (err) {
      throw new Error(friendlyFirestoreError(err, 'Could not finish onboarding. Try again.'));
    }

    firebaseUpdateProfile(user, { displayName: profileDoc.fullName }).catch(() => {});

    if (payload.verificationMethod && payload.verificationMethod !== 'none') {
      try {
        await setDoc(doc(db, 'verification_requests', user.uid), {
          uid: user.uid,
          fullName: profileDoc.fullName,
          username: cleanUsername,
          university: payload.university,
          method: payload.verificationMethod,
          schoolEmail: payload.schoolEmail?.trim() || '',
          idPhotoUrl: payload.idPhotoUrl || '',
          status: 'pending',
          createdAt: now,
        });
      } catch (err) {
        console.error('[AuthContext] Verification submission warning:', err);
      }
    }

    const refUsername = payload.referredBy?.trim().toLowerCase();
    if (refUsername && refUsername !== cleanUsername) {
      try {
        const refSnap = await getDoc(doc(db, 'usernames', refUsername));
        if (refSnap.exists()) {
          const inviterUid = refSnap.data().uid as string;
          if (inviterUid && inviterUid !== user.uid) {
            await setDoc(doc(db, 'invites', `${inviterUid}_${user.uid}`), {
              inviterUid,
              inviterUsername: refUsername,
              inviteeUid: user.uid,
              inviteeName: profileDoc.fullName,
              inviteeUsername: cleanUsername,
              createdAt: now,
            });
            await updateDoc(doc(db, 'profiles', inviterUid), {
              referralsCount: increment(1),
              starsReceived: increment(5),
              updatedAt: now,
            });
            await setDoc(doc(db, 'notifications', `inv_${inviterUid}_${user.uid}`), {
              recipientUid: inviterUid,
              actorUid: user.uid,
              actorName: profileDoc.fullName,
              actorUsername: cleanUsername,
              type: 'invite',
              preview: 'joined NIGINE with your invite link (+5 bonus stars)',
              read: false,
              createdAt: now,
            });
          }
        }
      } catch {
        // Non-blocking referral attribution
      }
    }
  }, []);

  const updateMyProfile = useCallback(async (updates: Partial<StudentProfile>) => {
    const user = auth.currentUser;
    if (!user) throw new Error('Sign in required');
    const allowed: Record<string, unknown> = {
      updatedAt: new Date().toISOString(),
    };
    const keys: (keyof StudentProfile)[] = [
      'fullName',
      'university',
      'universityShort',
      'discipline',
      'level',
      'bio',
      'website',
      'avatarUrl',
      'bannerUrl',
    ];
    for (const k of keys) {
      if (updates[k] !== undefined) allowed[k] = updates[k];
    }

    try {
      await updateDoc(doc(db, 'profiles', user.uid), allowed);
      if (updates.avatarUrl !== undefined || updates.fullName !== undefined) {
        await firebaseUpdateProfile(user, {
          ...(updates.avatarUrl !== undefined ? { photoURL: updates.avatarUrl } : {}),
          ...(updates.fullName !== undefined ? { displayName: updates.fullName } : {}),
        }).catch((err) => {
          console.error('[AuthContext] Auth profile sync warning:', err);
        });
      }
      setProfile((prev) => (prev ? { ...prev, ...updates } : prev));
    } catch (err) {
      throw new Error(friendlyFirestoreError(err, 'Could not update profile.'));
    }
  }, []);

  const toggleBookmark = useCallback(
    async (postId: string) => {
      const uid = auth.currentUser?.uid;
      if (!uid || !userPrivate) return false;
      const has = userPrivate.bookmarkedPostIds?.includes(postId) ?? false;
      await updateDoc(doc(db, 'users', uid), {
        bookmarkedPostIds: has ? arrayRemove(postId) : arrayUnion(postId),
        updatedAt: new Date().toISOString(),
      });
      return !has;
    },
    [userPrivate]
  );

  const toggleRsvp = useCallback(
    async (eventId: string) => {
      const uid = auth.currentUser?.uid;
      if (!uid || !userPrivate) return false;
      const has = userPrivate.rsvpEventIds?.includes(eventId) ?? false;
      await updateDoc(doc(db, 'users', uid), {
        rsvpEventIds: has ? arrayRemove(eventId) : arrayUnion(eventId),
        updatedAt: new Date().toISOString(),
      });
      return !has;
    },
    [userPrivate]
  );

  const toggleBlockUser = useCallback(
    async (targetUid: string) => {
      const uid = auth.currentUser?.uid;
      if (!uid || !userPrivate) return;
      const has = userPrivate.blockedUids?.includes(targetUid) ?? false;
      await updateDoc(doc(db, 'users', uid), {
        blockedUids: has ? arrayRemove(targetUid) : arrayUnion(targetUid),
        updatedAt: new Date().toISOString(),
      });
    },
    [userPrivate]
  );

  const toggleMuteUser = useCallback(
    async (targetUid: string) => {
      const uid = auth.currentUser?.uid;
      if (!uid || !userPrivate) return;
      const has = userPrivate.mutedUids?.includes(targetUid) ?? false;
      await updateDoc(doc(db, 'users', uid), {
        mutedUids: has ? arrayRemove(targetUid) : arrayUnion(targetUid),
        updatedAt: new Date().toISOString(),
      });
    },
    [userPrivate]
  );

  return (
    <AuthContext.Provider
      value={{
        authStatus,
        firebaseUser,
        userPrivate,
        profile,
        loading,
        isAdmin,
        isEmailVerified,
        needsOnboarding,
        sessionMessage,
        clearSessionMessage,
        signUpWithEmail,
        signInWithEmail,
        signInWithGoogle,
        resetPassword,
        resendVerificationEmail,
        refreshVerificationStatus,
        logout,
        checkUsernameAvailable,
        completeOnboarding,
        updateMyProfile,
        toggleBookmark,
        toggleRsvp,
        toggleBlockUser,
        toggleMuteUser,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider');
  return ctx;
}

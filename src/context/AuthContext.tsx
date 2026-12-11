import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  User,
  createUserWithEmailAndPassword,
  getRedirectResult,
  onAuthStateChanged,
  onIdTokenChanged,
  reload,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  signInWithRedirect,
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
import {
  ADMIN_EMAIL,
  auth,
  db,
  firebaseConfigSource,
  firebasePublicConfig,
  firestoreDatabaseId,
  googleProvider,
} from '../lib/firebase';
import { EngineeringLevel, StudentProfile, UserPrivate } from '../types';
import { NIGERIAN_INSTITUTIONS } from '../data/universities';
import {
  StructuredAppError,
  isRunningInIframe,
  mapAuthStepError,
  mapFirestoreStepError,
} from '../lib/firestoreErrors';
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
  profileError: StructuredAppError | null;
  clearSessionMessage: () => void;
  clearProfileError: () => void;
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
]);

const IFRAME_POPUP_ERROR_CODES = new Set([
  'auth/popup-blocked',
  'auth/popup-closed-by-user',
  'auth/cancelled-popup-request',
  'auth/web-storage-unsupported',
  'auth/operation-not-supported-in-this-environment',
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
  const [profileError, setProfileError] = useState<StructuredAppError | null>(null);

  const ensuredUidRef = useRef<string | null>(null);
  const loggingOutRef = useRef(false);
  const docUnsubsRef = useRef<Array<() => void>>([]);

  const clearSessionMessage = useCallback(() => {
    setSessionMessage('');
  }, []);

  const clearProfileError = useCallback(() => {
    setProfileError(null);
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
   * 1. Unsubscribe every active Firestore listener (avoiding permission errors after sign-out)
   * 2. Clear React user & profile state immediately
   * 3. Call Firebase signOut(auth)
   * 4. Wipe user-scoped localStorage, sessionStorage, and IndexedDB caches
   * 5. Navigate to /login with { replace: true }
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
        setProfileError(null);
        setAuthStatus('signedOut');

        if (options?.reason) {
          setSessionMessage(options.reason);
        } else {
          setSessionMessage('');
        }

        try {
          await signOut(auth);
        } catch (err) {
          console.error('[Auth Step: logout]', err);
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

  // Complete any top-level Google redirect login cleanly (never treats errors as logged-out)
  useEffect(() => {
    if (isRunningInIframe()) return;
    getRedirectResult(auth).catch((err) => {
      const mapped = mapAuthStepError('google-signin', err);
      setSessionMessage(mapped.friendlyMessage);
    });
  }, []);

  // Live Firebase Auth state (single source of truth; errors never force signedOut unless token is invalid/revoked)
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
        setProfileError(null);
        setAuthStatus('signedOut');
        return;
      }

      setAuthStatus('loading');
      try {
        await user.getIdToken();
      } catch (err: unknown) {
        const code = (err as { code?: string })?.code || '';
        console.error('[Auth Step: authentication] Token check failed:', {
          code,
          message: err instanceof Error ? err.message : String(err),
          projectId: firebasePublicConfig.projectId,
          configSource: firebaseConfigSource,
        });
        if (EXPIRED_TOKEN_CODES.has(code)) {
          await logout({
            reason: 'Your session expired. Please sign in again.',
            redirectTo: '/login',
          });
          return;
        }
        // Transient network / non-expiry errors must NOT force the user into signedOut
      }

      if (!active) return;
      setFirebaseUser(user);
    });

    const unsubToken = onIdTokenChanged(auth, async (user) => {
      if (!active || !user || loggingOutRef.current) return;
      try {
        await user.getIdToken();
      } catch (err: unknown) {
        const code = (err as { code?: string })?.code || '';
        if (EXPIRED_TOKEN_CODES.has(code)) {
          console.error('[Auth Step: authentication] ID token expired/revoked:', code, err);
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

  // Separate steps after login: (1) Profile Read -> (2) Profile Create (if missing).
  // Errors are captured in `profileError` and logged with projectId & databaseId,
  // and `finally` ALWAYS resolves `authStatus` to 'signedIn' (never stuck loading, never logged out).
  useEffect(() => {
    if (!firebaseUser) return;

    let cancelled = false;
    let privLoaded = false;
    let profLoaded = false;
    let readFailed = false;
    let latestPriv: UserPrivate | null = null;
    let latestProf: StudentProfile | null = null;

    const ensureMissingDocsAfterLogin = async () => {
      if (cancelled || !privLoaded || !profLoaded) return;
      if (ensuredUidRef.current === firebaseUser.uid) {
        setAuthStatus('signedIn');
        return;
      }
      ensuredUidRef.current = firebaseUser.uid;

      // If profile-read already failed (e.g. permission-denied or database not found),
      // keep the user signed in and surface the diagnostic error without attempting blind writes.
      if (readFailed) {
        if (!cancelled) setAuthStatus('signedIn');
        return;
      }

      try {
        // Step: profile-create (private user doc)
        if (!latestPriv) {
          try {
            const defaultPriv = buildDefaultPrivateDoc(firebaseUser, Boolean(latestProf));
            await setDoc(doc(db, 'users', firebaseUser.uid), defaultPriv);
            latestPriv = defaultPriv;
            if (!cancelled) {
              setUserPrivate(defaultPriv);
              setProfileError(null);
            }
          } catch (createPrivErr) {
            const mapped = mapFirestoreStepError(
              'profile-create',
              createPrivErr,
              'Signed in, but could not initialize your private user record.'
            );
            if (!cancelled) setProfileError(mapped);
            return;
          }
        }

        // Step: profile-create (repair missing profile doc if already marked onboarded)
        if (latestPriv.onboarded && !latestProf) {
          try {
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

            if (!cancelled) {
              setProfile(repairedProfile);
              setProfileError(null);
            }
          } catch (repairErr) {
            const mapped = mapFirestoreStepError(
              'profile-create',
              repairErr,
              'Signed in, but could not restore your profile record.'
            );
            if (!cancelled) setProfileError(mapped);
          }
        }
      } finally {
        if (!cancelled) setAuthStatus('signedIn');
      }
    };

    const finishIfReady = () => {
      if (privLoaded && profLoaded) {
        void ensureMissingDocsAfterLogin();
      }
    };

    // Step: profile-read (private user document)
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
          readFailed = true;
          const mapped = mapFirestoreStepError(
            'profile-read',
            err,
            'Signed in, but could not load your account settings.'
          );
          setProfileError(mapped);
          privLoaded = true;
          finishIfReady();
        }
      )
    );

    // Step: profile-read (public profile document)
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
          readFailed = true;
          const mapped = mapFirestoreStepError(
            'profile-read',
            err,
            'Signed in, but could not load your student profile.'
          );
          setProfileError(mapped);
          profLoaded = true;
          finishIfReady();
        }
      )
    );

    docUnsubsRef.current = [unsubPrivate, unsubProfile];

    // Safety guard so auth hydration never stalls indefinitely on degraded networks
    const safetyTimer = window.setTimeout(() => {
      if (!cancelled) {
        setAuthStatus('signedIn');
      }
    }, 8000);

    return () => {
      cancelled = true;
      window.clearTimeout(safetyTimer);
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
  // Only send to onboarding if signed in and profile read actually confirmed no profile exists
  const needsOnboarding = Boolean(
    authStatus === 'signedIn' && firebaseUser && !profile && !profileError
  );

  // Step: authentication (Email signup — never uses popups)
  const signUpWithEmail = useCallback(async (email: string, password: string) => {
    setSessionMessage('');
    setProfileError(null);
    const cred = await createUserWithEmailAndPassword(auth, email.trim(), password);
    sendEmailVerification(cred.user).catch((err) => {
      console.error('[Auth Step: verification-email]', (err as { code?: string })?.code, err);
    });
  }, []);

  // Step: authentication (Email sign-in — never uses popups)
  const signInWithEmail = useCallback(async (email: string, password: string) => {
    setSessionMessage('');
    setProfileError(null);
    await signInWithEmailAndPassword(auth, email.trim(), password);
  }, []);

  // Step: google-signin (Popup first; iframe-safe fallback with new-tab prompt; redirect only top-level)
  const signInWithGoogle = useCallback(async () => {
    setSessionMessage('');
    setProfileError(null);
    const inIframe = isRunningInIframe();

    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err: unknown) {
      const code = String((err as { code?: string })?.code || '');
      const msg = err instanceof Error ? err.message : String(err || '');
      const lower = msg.toLowerCase();
      const isIframeOrStorageIssue =
        IFRAME_POPUP_ERROR_CODES.has(code) ||
        lower.includes('storage') ||
        lower.includes('iframe') ||
        lower.includes('cross-origin') ||
        lower.includes('missing initial state');

      // Normal top-level browsing: fall back to signInWithRedirect only when popup is blocked
      if (!inIframe && code === 'auth/popup-blocked') {
        console.warn('[Auth Step: google-signin] Popup blocked in top-level window; switching to signInWithRedirect.');
        await signInWithRedirect(auth, googleProvider);
        return;
      }

      // Embedded iframe (AI Studio preview): never call signInWithRedirect; tell UI to show new-tab button
      if (inIframe && isIframeOrStorageIssue) {
        const tagged = Object.assign(
          err instanceof Error ? err : new Error(msg || 'Google popup blocked in preview frame'),
          { code: code || 'auth/popup-blocked', needsNewTab: true }
        );
        throw tagged;
      }

      throw err;
    }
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
      mapFirestoreStepError('profile-read', err, 'Could not check username availability.');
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

    // Separate step: profile-create transaction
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
      setProfileError(null);
    } catch (err) {
      const mapped = mapFirestoreStepError(
        'profile-create',
        err,
        'Could not finish onboarding. Try again.'
      );
      throw new Error(mapped.friendlyMessage);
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
        console.error('[Firestore Step: verification-create]', {
          projectId: firebasePublicConfig.projectId,
          databaseId: firestoreDatabaseId,
          err,
        });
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
          console.error('[Auth Step: profile-sync]', err);
        });
      }
      setProfile((prev) => (prev ? { ...prev, ...updates } : prev));
    } catch (err) {
      const mapped = mapFirestoreStepError('firestore', err, 'Could not update profile.');
      throw new Error(mapped.friendlyMessage);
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
        profileError,
        clearSessionMessage,
        clearProfileError,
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

import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  User,
  applyActionCode,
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
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  increment,
  limit,
  onSnapshot,
  query,
  runTransaction,
  setDoc,
  updateDoc,
  where,
  writeBatch,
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
  clearSessionHintCache,
  getWasSignedInHint,
  readCachedSessionHint,
  registerFirestoreListener,
  setWasSignedInHint,
  unsubscribeAllFirestoreListeners,
  writeCachedSessionHint,
} from '../lib/sessionCleanup';
import {
  clearAuthorProfileCache,
  primeAuthorProfileCache,
} from '../lib/authorProfileCache';

export type AuthStatus = 'loading' | 'signedIn' | 'signedOut';

const AUTH_CHECK_HARD_TIMEOUT_MS = 2000;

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
  wasSignedInHint: boolean;
  profileHydrated: boolean;
  firebaseUser: User | null;
  userPrivate: UserPrivate | null;
  profile: StudentProfile | null;
  loading: boolean;
  isAdmin: boolean;
  isEmailVerified: boolean;
  needsOnboarding: boolean;
  sessionMessage: string;
  profileError: StructuredAppError | null;
  verificationModalAction: string | null;
  openVerificationPrompt: (actionLabel?: string) => void;
  closeVerificationPrompt: () => void;
  requireVerifiedEmail: (actionLabel: string) => boolean;
  clearSessionMessage: () => void;
  clearProfileError: () => void;
  signUpWithEmail: (
    email: string,
    password: string
  ) => Promise<{ verificationSent: boolean; verificationError?: string }>;
  signInWithEmail: (email: string, password: string) => Promise<void>;
  signInWithGoogle: () => Promise<void>;
  resetPassword: (email: string) => Promise<void>;
  resendVerificationEmail: () => Promise<void>;
  refreshVerificationStatus: () => Promise<boolean>;
  applyVerificationCode: (oobCode: string) => Promise<{ ok: boolean; email?: string; error?: StructuredAppError }>;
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
  // Always create client records as 'student'; admin access is determined via Firestore or verified admin claim.
  return {
    uid: user.uid,
    email: (user.email || '').slice(0, 200),
    role: 'student',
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

function sanitizeHttpPhotoUrl(raw?: string | null): string {
  if (!raw) return '';
  const trimmed = raw.trim();
  if (!/^https?:\/\//i.test(trimmed)) return '';
  return trimmed.length <= 950 ? trimmed : '';
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const navigate = useNavigate();

  const initialHintRef = useRef<boolean>(getWasSignedInHint());
  const initialCacheRef = useRef(readCachedSessionHint());

  // Never block public pages on startup when hint is false; only show brief skeleton if hint is true.
  const [authStatus, setAuthStatus] = useState<AuthStatus>(
    initialHintRef.current ? 'loading' : 'signedOut'
  );
  const [wasSignedInHint, setWasSignedInHintState] = useState<boolean>(initialHintRef.current);
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [userPrivate, setUserPrivate] = useState<UserPrivate | null>(
    () => (initialCacheRef.current?.userPrivate as UserPrivate | null) ?? null
  );
  const [profile, setProfile] = useState<StudentProfile | null>(
    () => (initialCacheRef.current?.profile as StudentProfile | null) ?? null
  );
  const [profileHydrated, setProfileHydrated] = useState<boolean>(false);
  const [sessionMessage, setSessionMessage] = useState('');
  const [profileError, setProfileError] = useState<StructuredAppError | null>(null);
  const [verificationModalAction, setVerificationModalAction] = useState<string | null>(null);
  const [emailVerifiedOverride, setEmailVerifiedOverride] = useState(false);

  const ensuredUidRef = useRef<string | null>(null);
  const adminStarsSyncedUidRef = useRef<string | null>(null);
  const loggingOutRef = useRef(false);
  const docUnsubsRef = useRef<Array<() => void>>([]);
  const latestUidRef = useRef<string | null>(null);

  const openVerificationPrompt = useCallback((actionLabel = 'continue') => {
    setVerificationModalAction(actionLabel);
  }, []);

  const closeVerificationPrompt = useCallback(() => {
    setVerificationModalAction(null);
  }, []);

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

  const logout = useCallback(
    async (options?: { reason?: string; redirectTo?: string }) => {
      if (loggingOutRef.current) return;
      loggingOutRef.current = true;
      try {
        stopInternalDocListeners();
        unsubscribeAllFirestoreListeners();

        clearSessionHintCache();
        clearAuthorProfileCache();
        setWasSignedInHintState(false);

        ensuredUidRef.current = null;
        adminStarsSyncedUidRef.current = null;
        latestUidRef.current = null;
        setFirebaseUser(null);
        setUserPrivate(null);
        setProfile(null);
        setProfileHydrated(false);
        setProfileError(null);
        setVerificationModalAction(null);
        setEmailVerifiedOverride(false);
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
        setWasSignedInHint(false);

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

  // Complete any top-level Google redirect login cleanly (non-blocking)
  useEffect(() => {
    if (isRunningInIframe()) return;
    getRedirectResult(auth).catch((err) => {
      const mapped = mapAuthStepError('google-signin', err);
      setSessionMessage(mapped.friendlyMessage);
    });
  }, []);

  // Fast, non-blocking live Firebase Auth listener with a hard 2s cap
  useEffect(() => {
    let active = true;
    let firstAuthEventSettled = false;

    const hardTimer = window.setTimeout(() => {
      if (!active || firstAuthEventSettled) return;
      // Never block UI past 2 seconds: fall back to logged out and continue verifying silently in background
      clearSessionHintCache();
      setWasSignedInHintState(false);
      setProfile(null);
      setUserPrivate(null);
      setProfileHydrated(false);
      setAuthStatus('signedOut');
    }, AUTH_CHECK_HARD_TIMEOUT_MS);

    const unsubAuth = onAuthStateChanged(auth, (user) => {
      if (!active) return;
      firstAuthEventSettled = true;
      window.clearTimeout(hardTimer);

      if (!user) {
        stopInternalDocListeners();
        unsubscribeAllFirestoreListeners();
        clearSessionHintCache();
        setWasSignedInHintState(false);
        ensuredUidRef.current = null;
        adminStarsSyncedUidRef.current = null;
        latestUidRef.current = null;
        setFirebaseUser(null);
        setUserPrivate(null);
        setProfile(null);
        setProfileHydrated(false);
        setProfileError(null);
        setEmailVerifiedOverride(false);
        setAuthStatus('signedOut');
        return;
      }

      latestUidRef.current = user.uid;
      setEmailVerifiedOverride(Boolean(user.emailVerified));
      setWasSignedInHint(true);
      setWasSignedInHintState(true);

      // If cached profile belongs to a different user, clear it immediately so accounts never bleed
      const cached = readCachedSessionHint();
      if (cached && cached.uid === user.uid) {
        setProfile((cached.profile as StudentProfile | null) ?? null);
        setUserPrivate((cached.userPrivate as UserPrivate | null) ?? null);
      } else {
        setProfile(null);
        setUserPrivate(null);
      }

      setFirebaseUser(user);
      setAuthStatus('signedIn');

      // Validate token in parallel without stalling UI paint
      user.getIdToken().catch((err: unknown) => {
        const code = (err as { code?: string })?.code || '';
        console.error('[Auth Step: authentication] Token check failed:', {
          code,
          message: err instanceof Error ? err.message : String(err),
          projectId: firebasePublicConfig.projectId,
          configSource: firebaseConfigSource,
        });
        if (EXPIRED_TOKEN_CODES.has(code)) {
          void logout({
            reason: 'Your session expired. Please sign in again.',
            redirectTo: '/login',
          });
        }
      });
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
      window.clearTimeout(hardTimer);
      unsubAuth();
      unsubToken();
    };
  }, [logout, stopInternalDocListeners]);

  // Load private & public profile in parallel and keep live listeners refreshed quietly
  useEffect(() => {
    if (!firebaseUser) return;

    let cancelled = false;
    const uid = firebaseUser.uid;
    let latestPriv: UserPrivate | null = null;
    let latestProf: StudentProfile | null = null;
    let privLoaded = false;
    let profLoaded = false;
    let readFailed = false;
    let deletionHandled = false;

    const handleApprovedDeletion = async () => {
      if (cancelled || deletionHandled) return;
      deletionHandled = true;
      await firebaseUser.delete().catch(() => {});
      if (cancelled) return;
      await logout({
        reason:
          'Your profile deletion request was approved by an administrator and your profile data has been removed.',
        redirectTo: '/login',
      });
    };

    const syncCache = (prof: StudentProfile | null, priv: UserPrivate | null) => {
      writeCachedSessionHint(
        uid,
        prof ? (prof as unknown as Record<string, unknown>) : null,
        priv ? (priv as unknown as Record<string, unknown>) : null
      );
    };

    const ensureMissingDocsAfterLogin = async () => {
      if (cancelled || !privLoaded || !profLoaded || deletionHandled) return;

      // Guard against recreating a profile whose deletion was approved by an admin
      try {
        const delSnap = await getDoc(doc(db, 'deletionRequests', uid));
        if (delSnap.exists() && delSnap.data()?.status === 'approved') {
          await handleApprovedDeletion();
          return;
        }
      } catch {
        // Ignore if deletionRequests read is temporarily unavailable
      }

      if (cancelled || deletionHandled) return;
      setProfileHydrated(true);

      if (ensuredUidRef.current === uid) return;
      ensuredUidRef.current = uid;

      if (readFailed) return;

      try {
        // Ensure a fresh ID token is attached before any Firestore write
        await firebaseUser.getIdToken(true);
      } catch {
        // ignore; write will report real code if unauthenticated
      }

      if (!latestPriv) {
        const userDocPath = `users/${uid}`;
        try {
          const defaultPriv = buildDefaultPrivateDoc(firebaseUser, Boolean(latestProf));
          await setDoc(doc(db, 'users', uid), defaultPriv, { merge: true });
          latestPriv = defaultPriv;
          if (!cancelled) {
            setUserPrivate(defaultPriv);
            setProfileError(null);
            syncCache(latestProf, defaultPriv);
          }
        } catch (createPrivErr) {
          const mapped = mapFirestoreStepError(
            'profile-create',
            createPrivErr,
            'Signed in, but could not initialize your private user record.',
            userDocPath
          );
          if (!cancelled) setProfileError(mapped);
          return;
        }
      }

      if (latestPriv.onboarded && !latestProf) {
        try {
          const baseHandle = buildFallbackUsername(firebaseUser);
          const now = new Date().toISOString();
          const rawDisplay = (firebaseUser.displayName || '').trim();
          const safeFullName = (rawDisplay.length >= 2 ? rawDisplay : 'Engineering Student').slice(0, 80);
          const repairedRole: 'student' | 'admin' =
            latestPriv.role === 'admin' ? 'admin' : 'student';

          let finalHandle = baseHandle;
          let finalRepairedProfile: StudentProfile | null = null;

          await runTransaction(db, async (tx) => {
            const profRef = doc(db, 'profiles', uid);
            const profSnap = await tx.get(profRef);
            if (profSnap.exists()) {
              finalRepairedProfile = profSnap.data() as StudentProfile;
              return;
            }

            const unameRef = doc(db, 'usernames', baseHandle);
            const unameSnap = await tx.get(unameRef);
            let targetUnameRef = unameRef;

            if (unameSnap.exists() && unameSnap.data()?.uid !== uid) {
              finalHandle = `${baseHandle.slice(0, 22)}_${Date.now().toString(36).slice(-5)}`;
              targetUnameRef = doc(db, 'usernames', finalHandle);
              const altSnap = await tx.get(targetUnameRef);
              if (!altSnap.exists() || altSnap.data()?.uid === uid) {
                tx.set(targetUnameRef, {
                  uid,
                  username: finalHandle,
                  createdAt: altSnap.exists() && altSnap.data()?.createdAt ? altSnap.data()?.createdAt : now,
                });
              }
            } else if (!unameSnap.exists() || !unameSnap.data()?.createdAt) {
              tx.set(targetUnameRef, {
                uid,
                username: finalHandle,
                createdAt: unameSnap.exists() && unameSnap.data()?.createdAt ? unameSnap.data()?.createdAt : now,
              });
            }

            const repairedProfile: StudentProfile = {
              uid,
              fullName: safeFullName,
              username: finalHandle,
              university: 'University of Lagos (UNILAG)',
              universityShort: 'UNILAG',
              discipline: 'General Engineering',
              level: '200L',
              bio: '',
              website: '',
              avatarUrl: sanitizeHttpPhotoUrl(firebaseUser.photoURL),
              bannerUrl: '',
              isNigerianStudent: true,
              verifiedStudent: false,
              starsReceived: 0,
              referralsCount: 0,
              followersCount: 0,
              followingCount: 0,
              role: repairedRole,
              joinedAt: now,
              updatedAt: now,
            };

            finalRepairedProfile = repairedProfile;
            tx.set(profRef, repairedProfile);
          });

          if (finalRepairedProfile) {
            latestProf = finalRepairedProfile;
            if (!cancelled) {
              setProfile(finalRepairedProfile);
              setProfileError(null);
              syncCache(finalRepairedProfile, latestPriv);
            }
          }
        } catch (repairErr) {
          const mapped = mapFirestoreStepError(
            'profile-create',
            repairErr,
            'Signed in, but could not restore your profile record.',
            `profiles/${uid}`
          );
          if (!cancelled) setProfileError(mapped);
        }
      }
    };

    // Kick off parallel one-shot fetches immediately alongside listeners for fastest hydration
    Promise.all([
      getDoc(doc(db, 'users', uid)),
      getDoc(doc(db, 'profiles', uid)),
    ])
      .then(([privSnap, profSnap]) => {
        if (cancelled) return;
        latestPriv = privSnap.exists() ? (privSnap.data() as UserPrivate) : null;
        latestProf = profSnap.exists() ? (profSnap.data() as StudentProfile) : null;
        setUserPrivate(latestPriv);
        setProfile(latestProf);
        setProfileError(null);
        privLoaded = true;
        profLoaded = true;
        syncCache(latestProf, latestPriv);
        void ensureMissingDocsAfterLogin();
      })
      .catch(() => {
        // Live listeners below handle updates & error reporting
      });

    let privFailed = false;
    let profFailed = false;

    const finishIfReady = () => {
      if (privLoaded && profLoaded) {
        readFailed = privFailed || profFailed;
        if (!readFailed) {
          setProfileError(null);
        }
        syncCache(latestProf, latestPriv);
        void ensureMissingDocsAfterLogin();
      }
    };

    const unsubPrivate = registerFirestoreListener(
      onSnapshot(
        doc(db, 'users', uid),
        (snap) => {
          if (cancelled) return;
          privFailed = false;
          latestPriv = snap.exists() ? (snap.data() as UserPrivate) : null;
          setUserPrivate(latestPriv);
          privLoaded = true;
          finishIfReady();
        },
        (err) => {
          if (cancelled) return;
          privFailed = true;
          readFailed = true;
          const mapped = mapFirestoreStepError(
            'profile-read',
            err,
            'Signed in, but could not load your account settings.'
          );
          setProfileError(mapped);
          privLoaded = true;
          setProfileHydrated(true);
        }
      )
    );

    const unsubProfile = registerFirestoreListener(
      onSnapshot(
        doc(db, 'profiles', uid),
        (snap) => {
          if (cancelled) return;
          profFailed = false;
          latestProf = snap.exists() ? (snap.data() as StudentProfile) : null;
          if (latestProf) {
            primeAuthorProfileCache(uid, latestProf);
          }
          setProfile(latestProf);
          profLoaded = true;
          finishIfReady();
        },
        (err) => {
          if (cancelled) return;
          profFailed = true;
          readFailed = true;
          const mapped = mapFirestoreStepError(
            'profile-read',
            err,
            'Signed in, but could not load your student profile.'
          );
          setProfileError(mapped);
          profLoaded = true;
          setProfileHydrated(true);
        }
      )
    );

    const unsubDeletion = registerFirestoreListener(
      onSnapshot(
        doc(db, 'deletionRequests', uid),
        (snap) => {
          if (cancelled) return;
          if (snap.exists() && snap.data()?.status === 'approved') {
            void handleApprovedDeletion();
          }
        },
        () => {
          // Non-fatal if deletionRequests listener cannot attach before login settles
        }
      )
    );

    docUnsubsRef.current = [unsubPrivate, unsubProfile, unsubDeletion];

    const safetyTimer = window.setTimeout(() => {
      if (!cancelled) setProfileHydrated(true);
    }, AUTH_CHECK_HARD_TIMEOUT_MS);

    return () => {
      cancelled = true;
      window.clearTimeout(safetyTimer);
      unsubPrivate();
      unsubProfile();
      unsubDeletion();
      docUnsubsRef.current = [];
    };
  }, [firebaseUser, logout]);

  const loading = authStatus === 'loading';
  const isGoogleUser = Boolean(
    firebaseUser?.providerData?.some((p) => p.providerId === 'google.com')
  );
  const isEmailVerified = Boolean(
    emailVerifiedOverride || firebaseUser?.emailVerified || isGoogleUser
  );
  const isAdmin = Boolean(
    authStatus === 'signedIn' &&
      firebaseUser &&
      ((isEmailVerified && firebaseUser.email?.toLowerCase() === ADMIN_EMAIL) ||
        userPrivate?.role === 'admin')
  );
  // Only trigger onboarding once live profile read has confirmed no profile exists
  const needsOnboarding = Boolean(
    authStatus === 'signedIn' && firebaseUser && profileHydrated && !profile && !profileError
  );

  // Ensure signed-in administrator holds at least 400 stars (Chief — highest reputation level)
  useEffect(() => {
    if (authStatus !== 'signedIn' || !firebaseUser || !isAdmin || !profile) return;
    if (profile.uid !== firebaseUser.uid) return;

    const currentStars = typeof profile.starsReceived === 'number' ? profile.starsReceived : 0;
    const needsStarPromotion = currentStars < 400;
    const needsRolePromotion = profile.role !== 'admin';
    if (!needsStarPromotion && !needsRolePromotion) {
      adminStarsSyncedUidRef.current = firebaseUser.uid;
      return;
    }
    if (adminStarsSyncedUidRef.current === firebaseUser.uid) return;
    adminStarsSyncedUidRef.current = firebaseUser.uid;

    const now = new Date().toISOString();
    const nextStars = Math.max(currentStars, 400);

    void updateDoc(doc(db, 'profiles', firebaseUser.uid), {
      starsReceived: nextStars,
      role: 'admin',
      updatedAt: now,
    })
      .then(() => {
        setProfile((prev) => {
          if (!prev || prev.uid !== firebaseUser.uid) return prev;
          const next: StudentProfile = {
            ...prev,
            starsReceived: Math.max(prev.starsReceived ?? 0, 400),
            role: 'admin',
            updatedAt: now,
          };
          primeAuthorProfileCache(firebaseUser.uid, next);
          writeCachedSessionHint(
            firebaseUser.uid,
            next as unknown as Record<string, unknown>,
            userPrivate ? (userPrivate as unknown as Record<string, unknown>) : null
          );
          return next;
        });
      })
      .catch((err) => {
        adminStarsSyncedUidRef.current = null;
        mapFirestoreStepError(
          'firestore',
          err,
          'Could not promote admin star level.',
          `profiles/${firebaseUser.uid}`
        );
      });
  }, [authStatus, firebaseUser, isAdmin, profile, userPrivate]);

  const requireVerifiedEmail = useCallback(
    (actionLabel: string) => {
      if (!auth.currentUser) return false;
      if (
        auth.currentUser.emailVerified ||
        auth.currentUser.providerData?.some((p) => p.providerId === 'google.com')
      ) {
        return true;
      }
      setVerificationModalAction(actionLabel);
      return false;
    },
    []
  );

  const sendVerificationEmailWithContinueUrl = useCallback(async (user: User) => {
    const continueUrl =
      typeof window !== 'undefined' ? `${window.location.origin}/verify-email` : '';
    if (continueUrl) {
      try {
        await sendEmailVerification(user, {
          url: continueUrl,
          handleCodeInApp: true,
        });
        return;
      } catch (err: unknown) {
        const code = String((err as { code?: string })?.code || '');
        if (
          code !== 'auth/unauthorized-continue-uri' &&
          code !== 'auth/invalid-continue-uri' &&
          code !== 'auth/missing-continue-uri'
        ) {
          throw err;
        }
        console.warn('[Auth Step: email-verification] Continue URI unauthorized; falling back.', {
          continueUrl,
          code,
        });
      }
    }
    await sendEmailVerification(user);
  }, []);

  // Automatically clear verification banner once the user verifies in another tab
  useEffect(() => {
    if (authStatus !== 'signedIn' || !firebaseUser || isEmailVerified) return;
    let active = true;

    const checkSilently = async () => {
      if (!active || !auth.currentUser) return;
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
      try {
        await reload(auth.currentUser);
        if (!active || !auth.currentUser) return;
        if (auth.currentUser.emailVerified) {
          await auth.currentUser.getIdToken(true);
          if (active && auth.currentUser) {
            setEmailVerifiedOverride(true);
            setFirebaseUser(auth.currentUser);
            setVerificationModalAction(null);
          }
        }
      } catch {
        // Silent background check; ignore transient offline/rate errors
      }
    };

    const onFocus = () => {
      void checkSilently();
    };
    const onVisibility = () => {
      if (document.visibilityState === 'visible') {
        void checkSilently();
      }
    };

    window.addEventListener('focus', onFocus);
    document.addEventListener('visibilitychange', onVisibility);
    const interval = window.setInterval(() => {
      void checkSilently();
    }, 6500);

    return () => {
      active = false;
      window.removeEventListener('focus', onFocus);
      document.removeEventListener('visibilitychange', onVisibility);
      window.clearInterval(interval);
    };
  }, [authStatus, firebaseUser, isEmailVerified]);

  const runWithNetworkRetry = async <T,>(fn: () => Promise<T>): Promise<T> => {
    const delays = [500, 1200];
    let lastErr: unknown;
    for (let attempt = 0; attempt <= delays.length; attempt += 1) {
      try {
        return await fn();
      } catch (err: unknown) {
        lastErr = err;
        const code = String((err as { code?: string })?.code || '');
        if (code !== 'auth/network-request-failed' || attempt === delays.length) {
          throw err;
        }
        await new Promise((r) => window.setTimeout(r, delays[attempt]));
      }
    }
    throw lastErr;
  };

  const signUpWithEmail = useCallback(
    async (email: string, password: string) => {
      setSessionMessage('');
      setProfileError(null);
      const cred = await runWithNetworkRetry(() =>
        createUserWithEmailAndPassword(auth, email.trim(), password)
      );
      await cred.user.getIdToken(true).catch(() => {});
      setWasSignedInHint(true);
      setWasSignedInHintState(true);
      try {
        await sendVerificationEmailWithContinueUrl(cred.user);
        return { verificationSent: true };
      } catch (err: unknown) {
        const mapped = mapAuthStepError('email-verification', err);
        return { verificationSent: false, verificationError: mapped.friendlyMessage };
      }
    },
    [sendVerificationEmailWithContinueUrl]
  );

  const signInWithEmail = useCallback(async (email: string, password: string) => {
    setSessionMessage('');
    setProfileError(null);
    const cred = await runWithNetworkRetry(() =>
      signInWithEmailAndPassword(auth, email.trim(), password)
    );
    await cred.user.getIdToken().catch(() => {});
    setWasSignedInHint(true);
    setWasSignedInHintState(true);
  }, []);

  const signInWithGoogle = useCallback(async () => {
    setSessionMessage('');
    setProfileError(null);
    const inIframe = isRunningInIframe();

    try {
      const cred = await signInWithPopup(auth, googleProvider);
      await cred.user.getIdToken().catch(() => {});
      setWasSignedInHint(true);
      setWasSignedInHintState(true);
    } catch (err: unknown) {
      const code = String((err as { code?: string })?.code || '');
      const msg = err instanceof Error ? err.message : String(err || '');
      const lower = msg.toLowerCase();
      const isIframeOrStorageIssue =
        IFRAME_POPUP_ERROR_CODES.has(code) ||
        code === 'auth/network-request-failed' ||
        lower.includes('storage') ||
        lower.includes('iframe') ||
        lower.includes('cross-origin') ||
        lower.includes('missing initial state');

      if (!inIframe && code === 'auth/popup-blocked') {
        console.warn('[Auth Step: google-signin] Popup blocked in top-level window; switching to signInWithRedirect.');
        await signInWithRedirect(auth, googleProvider);
        return;
      }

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
    await runWithNetworkRetry(() => sendPasswordResetEmail(auth, email.trim()));
  }, []);

  const resendVerificationEmail = useCallback(async () => {
    if (!auth.currentUser) throw new Error('Sign in first to resend a verification email.');
    await sendVerificationEmailWithContinueUrl(auth.currentUser);
  }, [sendVerificationEmailWithContinueUrl]);

  const refreshVerificationStatus = useCallback(async () => {
    if (!auth.currentUser) return false;
    await reload(auth.currentUser);
    const refreshed = auth.currentUser;
    const verified = Boolean(
      refreshed.emailVerified ||
        refreshed.providerData?.some((p) => p.providerId === 'google.com')
    );
    if (verified) {
      await refreshed.getIdToken(true);
      setEmailVerifiedOverride(true);
      setFirebaseUser(refreshed);
      setVerificationModalAction(null);
      return true;
    }
    return false;
  }, []);

  const applyVerificationCode = useCallback(async (oobCode: string) => {
    try {
      await applyActionCode(auth, oobCode);
      if (auth.currentUser) {
        await reload(auth.currentUser);
        await auth.currentUser.getIdToken(true);
        setEmailVerifiedOverride(Boolean(auth.currentUser.emailVerified));
        setFirebaseUser(auth.currentUser);
        setVerificationModalAction(null);
        return { ok: true, email: auth.currentUser.email || undefined };
      }
      return { ok: true };
    } catch (err: unknown) {
      const mapped = mapAuthStepError('email-verification', err);
      return { ok: false, error: mapped };
    }
  }, []);

  const checkUsernameAvailable = useCallback(async (raw: string) => {
    const clean = raw.trim().toLowerCase();
    if (!/^[a-z0-9_]{3,30}$/.test(clean)) return false;
    const path = `usernames/${clean}`;
    try {
      const snap = await getDoc(doc(db, 'usernames', clean));
      if (!snap.exists()) return true;
      return snap.data()?.uid === auth.currentUser?.uid;
    } catch (err) {
      mapFirestoreStepError('profile-read', err, 'Could not check username availability.', path);
      return false;
    }
  }, []);

  const completeOnboarding = useCallback(async (payload: OnboardingPayload) => {
    if (typeof auth.authStateReady === 'function') {
      await auth.authStateReady();
    }
    const user = auth.currentUser;
    if (!user) throw new Error('Sign in required before creating your profile.');

    // Force fresh ID token so Firestore security rules always see verified request.auth.uid
    try {
      await user.getIdToken(true);
    } catch (tokErr) {
      console.error('[Auth Step: profile-create] Could not refresh ID token:', {
        uid: user.uid,
        projectId: firebasePublicConfig.projectId,
        databaseId: firestoreDatabaseId,
        err: tokErr,
      });
      throw new Error('Your session is not ready yet. Please log out and sign in again.');
    }

    const cleanUsername = payload.username.trim().toLowerCase();
    if (!/^[a-z0-9_]{3,30}$/.test(cleanUsername)) {
      throw new Error('Username must be 3–30 lowercase letters, numbers, or underscores.');
    }

    const now = new Date().toISOString();
    const inst = NIGERIAN_INSTITUTIONS.find((i) => i.name === payload.university);
    // Client always registers as 'student'; admin access is verified via backend claim or admin user doc.
    const role: 'student' = 'student';

    const privateDoc: UserPrivate = {
      uid: user.uid,
      email: (user.email || '').slice(0, 200),
      role,
      referredBy: payload.referredBy?.trim().toLowerCase().slice(0, 40) || '',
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
      university: payload.university.slice(0, 140),
      universityShort: (inst?.short || payload.university).slice(0, 30),
      discipline: payload.discipline.slice(0, 80),
      level: payload.level,
      bio: payload.bio.trim().slice(0, 240),
      website: '',
      avatarUrl: sanitizeHttpPhotoUrl(user.photoURL),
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

    const usernamePath = `usernames/${cleanUsername}`;
    const userPath = `users/${user.uid}`;
    const profilePath = `profiles/${user.uid}`;
    let activeWritePath = `${usernamePath} + ${userPath} + ${profilePath}`;

    console.info('[Firestore Step: profile-create] Starting atomic onboarding transaction', {
      uid: user.uid,
      username: cleanUsername,
      projectId: firebasePublicConfig.projectId,
      databaseId: firestoreDatabaseId,
      paths: [usernamePath, userPath, profilePath],
    });

    let finalPrivateDoc: UserPrivate = privateDoc;
    let finalProfileDoc: StudentProfile = profileDoc;
    let prevUserWasOnboarded = false;
    let claimWasSkipped = false;

    const hasNonEmptyValue = (v: unknown): boolean =>
      v !== undefined && v !== null && v !== '';
    const cleanStringList = (v: unknown, maxLen: number): string[] =>
      Array.isArray(v)
        ? v.filter((item): item is string => typeof item === 'string').slice(0, maxLen)
        : [];
    const isFiniteNonNeg = (v: unknown, max?: number): v is number =>
      typeof v === 'number' &&
      Number.isFinite(v) &&
      v >= 0 &&
      (max === undefined || v <= max);

    try {
      await runTransaction(db, async (tx) => {
        const usernameRef = doc(db, 'usernames', cleanUsername);
        const userRef = doc(db, 'users', user.uid);
        const profileRef = doc(db, 'profiles', user.uid);

        activeWritePath = `${usernamePath}, ${userPath}, ${profilePath} (tx.get)`;
        const [existingClaim, existingUser, existingProfile] = await Promise.all([
          tx.get(usernameRef),
          tx.get(userRef),
          tx.get(profileRef),
        ]);

        if (existingClaim.exists() && existingClaim.data().uid !== user.uid) {
          throw new Error('That username is taken. Try another one.');
        }

        // 1. Idempotent username reservation (skip write if already owned & valid)
        activeWritePath = usernamePath;
        const claimData = existingClaim.exists() ? existingClaim.data() : null;
        const claimAlreadyClean =
          Boolean(claimData) &&
          claimData?.uid === user.uid &&
          claimData?.username === cleanUsername &&
          hasNonEmptyValue(claimData?.createdAt);
        claimWasSkipped = claimAlreadyClean;
        if (!claimAlreadyClean) {
          tx.set(usernameRef, {
            uid: user.uid,
            username: cleanUsername,
            createdAt: hasNonEmptyValue(claimData?.createdAt) ? claimData!.createdAt : now,
          });
        }

        // 2. Clean overwrite on users/{uid} preserving valid UserPrivate fields & Timestamp createdAt
        activeWritePath = userPath;
        const prevUser = existingUser.exists()
          ? (existingUser.data() as Partial<UserPrivate> & Record<string, unknown>)
          : null;
        prevUserWasOnboarded = Boolean(prevUser?.onboarded);
        const nextRole: 'student' | 'admin' =
          prevUser?.role === 'admin' ? 'admin' : 'student';
        const validTutorStyle =
          prevUser?.preferredTutorStyle === 'new' ||
          prevUser?.preferredTutorStyle === 'exam' ||
          prevUser?.preferredTutorStyle === 'deep' ||
          prevUser?.preferredTutorStyle === 'reallife'
            ? prevUser.preferredTutorStyle
            : undefined;
        const validSiwesProfile =
          prevUser?.siwesProfile !== null &&
          typeof prevUser?.siwesProfile === 'object' &&
          !Array.isArray(prevUser?.siwesProfile)
            ? prevUser.siwesProfile
            : undefined;

        const nextPrivateDoc: UserPrivate = {
          uid: user.uid,
          email: (user.email || (typeof prevUser?.email === 'string' ? prevUser.email : '') || '').slice(0, 200),
          role: nextRole,
          referredBy: privateDoc.referredBy,
          verificationStatus:
            prevUser?.verificationStatus === 'approved'
              ? 'approved'
              : privateDoc.verificationStatus,
          blockedUids: cleanStringList(prevUser?.blockedUids, 200),
          mutedUids: cleanStringList(prevUser?.mutedUids, 200),
          bookmarkedPostIds: cleanStringList(prevUser?.bookmarkedPostIds, 300),
          rsvpEventIds: cleanStringList(prevUser?.rsvpEventIds, 100),
          ...(isFiniteNonNeg(prevUser?.streakCount, 5000) ? { streakCount: prevUser.streakCount } : {}),
          ...(typeof prevUser?.lastStudyDate === 'string' && prevUser.lastStudyDate.length <= 20
            ? { lastStudyDate: prevUser.lastStudyDate }
            : {}),
          ...(isFiniteNonNeg(prevUser?.totalQuestionsAnswered)
            ? { totalQuestionsAnswered: prevUser.totalQuestionsAnswered }
            : {}),
          ...(isFiniteNonNeg(prevUser?.totalCorrectAnswers)
            ? { totalCorrectAnswers: prevUser.totalCorrectAnswers }
            : {}),
          ...(typeof prevUser?.examDate === 'string' && prevUser.examDate.length <= 30
            ? { examDate: prevUser.examDate }
            : {}),
          ...(typeof prevUser?.examTitle === 'string' && prevUser.examTitle.length <= 100
            ? { examTitle: prevUser.examTitle }
            : {}),
          ...(validTutorStyle ? { preferredTutorStyle: validTutorStyle } : {}),
          ...(validSiwesProfile ? { siwesProfile: validSiwesProfile } : {}),
          onboarded: true,
          createdAt: (hasNonEmptyValue(prevUser?.createdAt) ? prevUser!.createdAt : now) as string,
          updatedAt: now,
        };
        finalPrivateDoc = nextPrivateDoc;
        tx.set(userRef, nextPrivateDoc);

        // 3. Clean create or idempotent retry overwrite on profiles/{uid}
        activeWritePath = profilePath;
        const prevProf = existingProfile.exists()
          ? (existingProfile.data() as Partial<StudentProfile> & Record<string, unknown>)
          : null;
        const nextProfileDoc: StudentProfile = {
          uid: user.uid,
          fullName: profileDoc.fullName,
          username: cleanUsername,
          university: profileDoc.university,
          universityShort: profileDoc.universityShort,
          discipline: profileDoc.discipline,
          level: profileDoc.level,
          bio: profileDoc.bio,
          website: typeof prevProf?.website === 'string' ? prevProf.website.slice(0, 200) : '',
          avatarUrl:
            typeof prevProf?.avatarUrl === 'string' && prevProf.avatarUrl
              ? prevProf.avatarUrl.slice(0, 1000)
              : profileDoc.avatarUrl,
          bannerUrl:
            typeof prevProf?.bannerUrl === 'string' ? prevProf.bannerUrl.slice(0, 1000) : '',
          isNigerianStudent: true,
          verifiedStudent: Boolean(prevProf?.verifiedStudent),
          starsReceived: isFiniteNonNeg(prevProf?.starsReceived) ? prevProf.starsReceived : 0,
          referralsCount: isFiniteNonNeg(prevProf?.referralsCount) ? prevProf.referralsCount : 0,
          followersCount: isFiniteNonNeg(prevProf?.followersCount) ? prevProf.followersCount : 0,
          followingCount: isFiniteNonNeg(prevProf?.followingCount) ? prevProf.followingCount : 0,
          role: prevProf?.role === 'admin' ? 'admin' : nextRole,
          joinedAt: (hasNonEmptyValue(prevProf?.joinedAt) ? prevProf!.joinedAt : now) as string,
          updatedAt: now,
        };
        finalProfileDoc = nextProfileDoc;
        tx.set(profileRef, nextProfileDoc);
      });

      setProfile(finalProfileDoc);
      setUserPrivate(finalPrivateDoc);
      setProfileHydrated(true);
      setProfileError(null);
      writeCachedSessionHint(
        user.uid,
        finalProfileDoc as unknown as Record<string, unknown>,
        finalPrivateDoc as unknown as Record<string, unknown>
      );

      try {
        window.localStorage.removeItem(`nigine_onboarding_draft_${user.uid}`);
      } catch {
        // ignore
      }
    } catch (err) {
      let blamedPath = activeWritePath;
      const errCode = String((err as { code?: string })?.code || '');
      if (errCode === 'permission-denied') {
        try {
          await setDoc(doc(db, 'users', user.uid), {
            ...finalPrivateDoc,
            onboarded: prevUserWasOnboarded,
          });
          if (!claimWasSkipped) {
            try {
              const probeUnameRef = doc(db, 'usernames', cleanUsername);
              await setDoc(probeUnameRef, {
                uid: user.uid,
                username: cleanUsername,
                createdAt: now,
              });
              await deleteDoc(probeUnameRef).catch(() => {});
              blamedPath = profilePath;
            } catch {
              blamedPath = usernamePath;
            }
          } else {
            blamedPath = profilePath;
          }
        } catch {
          blamedPath = userPath;
        }
      }
      const mapped = mapFirestoreStepError(
        'profile-create',
        err,
        `Could not finish onboarding at ${blamedPath}. Try again.`,
        blamedPath
      );
      throw new Error(mapped.friendlyMessage);
    }

    firebaseUpdateProfile(user, { displayName: profileDoc.fullName }).catch(() => {});

    if (payload.verificationMethod && payload.verificationMethod !== 'none') {
      const verPath = `verification_requests/${user.uid}`;
      try {
        await setDoc(
          doc(db, 'verification_requests', user.uid),
          {
            uid: user.uid,
            fullName: profileDoc.fullName,
            username: cleanUsername,
            university: payload.university,
            method: payload.verificationMethod,
            schoolEmail: payload.schoolEmail?.trim() || '',
            idPhotoUrl: payload.idPhotoUrl || '',
            status: 'pending',
            createdAt: now,
          },
          { merge: true }
        );
      } catch (err) {
        mapFirestoreStepError('profile-create', err, 'Could not submit verification request.', verPath);
      }
    }

    const refUsername = payload.referredBy?.trim().toLowerCase();
    if (refUsername && refUsername !== cleanUsername) {
      let refPath = `usernames/${refUsername}`;
      try {
        const refSnap = await getDoc(doc(db, 'usernames', refUsername));
        if (refSnap.exists()) {
          const inviterUid = refSnap.data().uid as string;
          if (inviterUid && inviterUid !== user.uid) {
            refPath = `invites/${inviterUid}_${user.uid}`;
            const inviteSnap = await getDoc(doc(db, 'invites', `${inviterUid}_${user.uid}`));
            if (!inviteSnap.exists()) {
              await setDoc(doc(db, 'invites', `${inviterUid}_${user.uid}`), {
                inviterUid,
                inviterUsername: refUsername,
                inviteeUid: user.uid,
                inviteeName: profileDoc.fullName,
                inviteeUsername: cleanUsername,
                createdAt: now,
              });
              refPath = `profiles/${inviterUid}`;
              await updateDoc(doc(db, 'profiles', inviterUid), {
                referralsCount: increment(1),
                starsReceived: increment(5),
                updatedAt: now,
              });
              refPath = `notifications/inv_${inviterUid}_${user.uid}`;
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
        }
      } catch (err) {
        mapFirestoreStepError('profile-create', err, 'Referral attribution skipped.', refPath);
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

      // Firebase Auth photoURL rejects long data: or custom fs-media:// strings, so only sync HTTP(S) URLs
      const httpAvatar = updates.avatarUrl ? sanitizeHttpPhotoUrl(updates.avatarUrl) : '';
      if (httpAvatar || updates.fullName !== undefined) {
        await firebaseUpdateProfile(user, {
          ...(httpAvatar ? { photoURL: httpAvatar } : {}),
          ...(updates.fullName !== undefined ? { displayName: updates.fullName } : {}),
        }).catch((err) => {
          console.error('[Auth Step: profile-sync]', err);
        });
      }

      const now = allowed.updatedAt as string;
      let updatedSnapshot: StudentProfile | null = null;
      setProfile((prev) => {
        if (!prev) return prev;
        const next = { ...prev, ...updates };
        updatedSnapshot = next;
        primeAuthorProfileCache(user.uid, next);
        writeCachedSessionHint(
          user.uid,
          next as unknown as Record<string, unknown>,
          userPrivate ? (userPrivate as unknown as Record<string, unknown>) : null
        );
        return next;
      });

      if (
        updates.avatarUrl !== undefined ||
        updates.fullName !== undefined ||
        updates.universityShort !== undefined ||
        updates.discipline !== undefined
      ) {
        const postUpdates: Record<string, unknown> = { updatedAt: now };
        if (updates.avatarUrl !== undefined) postUpdates.authorAvatar = updates.avatarUrl;
        if (updates.fullName !== undefined) postUpdates.authorName = updates.fullName;
        if (updates.universityShort !== undefined) postUpdates.authorUniversity = updates.universityShort;
        if (updates.discipline !== undefined) postUpdates.authorDiscipline = updates.discipline;

        // Quietly propagate profile photo / display name changes to existing posts
        void getDocs(
          query(
            collection(db, 'posts'),
            where('visibility', '==', 'public'),
            where('authorId', '==', user.uid),
            limit(60)
          )
        )
          .then(async (snap) => {
            if (snap.empty) return;
            const batch = writeBatch(db);
            snap.docs.forEach((d) => batch.update(d.ref, postUpdates));
            await batch.commit();
          })
          .catch(() => {
            // Non-blocking; live author cache already reflects updated avatar
          });
      }

      if (!updatedSnapshot) {
        primeAuthorProfileCache(user.uid, updates);
      }
    } catch (err) {
      const mapped = mapFirestoreStepError('firestore', err, 'Could not update profile.');
      throw new Error(mapped.friendlyMessage);
    }
  }, [userPrivate]);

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
        wasSignedInHint,
        profileHydrated,
        firebaseUser,
        userPrivate,
        profile,
        loading,
        isAdmin,
        isEmailVerified,
        needsOnboarding,
        sessionMessage,
        profileError,
        verificationModalAction,
        openVerificationPrompt,
        closeVerificationPrompt,
        requireVerifiedEmail,
        clearSessionMessage,
        clearProfileError,
        signUpWithEmail,
        signInWithEmail,
        signInWithGoogle,
        resetPassword,
        resendVerificationEmail,
        refreshVerificationStatus,
        applyVerificationCode,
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

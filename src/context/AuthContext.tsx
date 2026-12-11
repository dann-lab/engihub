import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import {
  User,
  createUserWithEmailAndPassword,
  onAuthStateChanged,
  reload,
  sendEmailVerification,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
} from 'firebase/auth';
import {
  doc,
  getDoc,
  increment,
  onSnapshot,
  setDoc,
  updateDoc,
  arrayUnion,
  arrayRemove,
} from 'firebase/firestore';
import { ADMIN_EMAIL, auth, db, googleProvider } from '../lib/firebase';
import { EngineeringLevel, StudentProfile, UserPrivate } from '../types';
import { NIGERIAN_INSTITUTIONS } from '../data/universities';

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
  firebaseUser: User | null;
  userPrivate: UserPrivate | null;
  profile: StudentProfile | null;
  loading: boolean;
  isAdmin: boolean;
  isEmailVerified: boolean;
  needsOnboarding: boolean;
  signUpWithEmail: (email: string, password: string) => Promise<void>;
  signInWithEmail: (email: string, password: string) => Promise<void>;
  signInWithGoogle: () => Promise<void>;
  resendVerificationEmail: () => Promise<void>;
  refreshVerificationStatus: () => Promise<boolean>;
  logout: () => Promise<void>;
  checkUsernameAvailable: (username: string) => Promise<boolean>;
  completeOnboarding: (payload: OnboardingPayload) => Promise<void>;
  updateMyProfile: (updates: Partial<StudentProfile>) => Promise<void>;
  toggleBookmark: (postId: string) => Promise<boolean>;
  toggleRsvp: (eventId: string) => Promise<boolean>;
  toggleBlockUser: (targetUid: string) => Promise<void>;
  toggleMuteUser: (targetUid: string) => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [userPrivate, setUserPrivate] = useState<UserPrivate | null>(null);
  const [profile, setProfile] = useState<StudentProfile | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const unsubAuth = onAuthStateChanged(auth, (user) => {
      setFirebaseUser(user);
      if (!user) {
        setUserPrivate(null);
        setProfile(null);
        setLoading(false);
      }
    });
    return unsubAuth;
  }, []);

  useEffect(() => {
    if (!firebaseUser) return;
    if (!firebaseUser.emailVerified) {
      setLoading(false);
      return;
    }

    let privLoaded = false;
    let profLoaded = false;
    const finishIfReady = () => {
      if (privLoaded && profLoaded) setLoading(false);
    };

    const unsubPrivate = onSnapshot(
      doc(db, 'users', firebaseUser.uid),
      (snap) => {
        setUserPrivate(snap.exists() ? (snap.data() as UserPrivate) : null);
        privLoaded = true;
        finishIfReady();
      },
      () => {
        privLoaded = true;
        finishIfReady();
      }
    );

    const unsubProfile = onSnapshot(
      doc(db, 'profiles', firebaseUser.uid),
      (snap) => {
        setProfile(snap.exists() ? (snap.data() as StudentProfile) : null);
        profLoaded = true;
        finishIfReady();
      },
      () => {
        profLoaded = true;
        finishIfReady();
      }
    );

    return () => {
      unsubPrivate();
      unsubProfile();
    };
  }, [firebaseUser, firebaseUser?.emailVerified]);

  const isEmailVerified = Boolean(firebaseUser?.emailVerified);
  const isAdmin = Boolean(
    isEmailVerified &&
      (firebaseUser?.email?.toLowerCase() === ADMIN_EMAIL || userPrivate?.role === 'admin')
  );
  const needsOnboarding = Boolean(firebaseUser && isEmailVerified && !profile);

  const signUpWithEmail = useCallback(async (email: string, password: string) => {
    const cred = await createUserWithEmailAndPassword(auth, email.trim(), password);
    await sendEmailVerification(cred.user);
  }, []);

  const signInWithEmail = useCallback(async (email: string, password: string) => {
    await signInWithEmailAndPassword(auth, email.trim(), password);
  }, []);

  const signInWithGoogle = useCallback(async () => {
    await signInWithPopup(auth, googleProvider);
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

  const logout = useCallback(async () => {
    await signOut(auth);
  }, []);

  const checkUsernameAvailable = useCallback(async (raw: string) => {
    const clean = raw.trim().toLowerCase();
    if (!/^[a-z0-9_]{3,30}$/.test(clean)) return false;
    try {
      const snap = await getDoc(doc(db, 'usernames', clean));
      return !snap.exists();
    } catch {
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

    const existingClaim = await getDoc(doc(db, 'usernames', cleanUsername));
    if (existingClaim.exists() && existingClaim.data().uid !== user.uid) {
      throw new Error('That @username is already taken. Try another one.');
    }

    const now = new Date().toISOString();
    const inst = NIGERIAN_INSTITUTIONS.find((i) => i.name === payload.university);
    const role: 'student' | 'admin' =
      user.email?.toLowerCase() === ADMIN_EMAIL ? 'admin' : 'student';

    // Claim unique username
    await setDoc(doc(db, 'usernames', cleanUsername), {
      uid: user.uid,
      username: cleanUsername,
      createdAt: now,
    });

    // Private user record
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
    await setDoc(doc(db, 'users', user.uid), privateDoc);

    // Public student profile
    const profileDoc: StudentProfile = {
      uid: user.uid,
      fullName: payload.fullName.trim(),
      username: cleanUsername,
      university: payload.university,
      universityShort: inst?.short || payload.university.slice(0, 14),
      discipline: payload.discipline,
      level: payload.level,
      bio: payload.bio.trim(),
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
    await setDoc(doc(db, 'profiles', user.uid), profileDoc);

    // Optional verification submission
    if (payload.verificationMethod && payload.verificationMethod !== 'none') {
      await setDoc(doc(db, 'verification_requests', user.uid), {
        uid: user.uid,
        fullName: payload.fullName.trim(),
        username: cleanUsername,
        university: payload.university,
        method: payload.verificationMethod,
        schoolEmail: payload.schoolEmail?.trim() || '',
        idPhotoUrl: payload.idPhotoUrl || '',
        status: 'pending',
        createdAt: now,
      });
    }

    // Credit inviter referral if valid @ref was supplied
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
              inviteeName: payload.fullName.trim(),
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
              actorName: payload.fullName.trim(),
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
    const uid = auth.currentUser?.uid;
    if (!uid) throw new Error('Sign in required');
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
    await updateDoc(doc(db, 'profiles', uid), allowed);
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
        firebaseUser,
        userPrivate,
        profile,
        loading,
        isAdmin,
        isEmailVerified,
        needsOnboarding,
        signUpWithEmail,
        signInWithEmail,
        signInWithGoogle,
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

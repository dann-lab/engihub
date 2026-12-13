import { useEffect, useState } from 'react';
import { doc, getDoc } from 'firebase/firestore';
import { auth, db } from './firebase';
import { StudentProfile } from '../types';

export interface LiveAuthorInfo {
  uid: string;
  fullName: string;
  username: string;
  avatarUrl: string;
  universityShort?: string;
  verifiedStudent: boolean;
}

const authorCache = new Map<string, LiveAuthorInfo>();
const inflightFetches = new Map<string, Promise<LiveAuthorInfo | null>>();
const subscribers = new Map<string, Set<(info: LiveAuthorInfo) => void>>();

function notifySubscribers(uid: string, info: LiveAuthorInfo) {
  const subs = subscribers.get(uid);
  if (!subs) return;
  subs.forEach((cb) => cb(info));
}

export function primeAuthorProfileCache(
  uid: string,
  profile: Partial<StudentProfile> & { fullName?: string; username?: string }
): void {
  if (!uid) return;
  const existing = authorCache.get(uid);
  const next: LiveAuthorInfo = {
    uid,
    fullName: profile.fullName ?? existing?.fullName ?? '',
    username: profile.username ?? existing?.username ?? '',
    avatarUrl: profile.avatarUrl !== undefined ? profile.avatarUrl : (existing?.avatarUrl ?? ''),
    universityShort:
      profile.universityShort !== undefined
        ? profile.universityShort
        : existing?.universityShort,
    verifiedStudent:
      profile.verifiedStudent !== undefined
        ? Boolean(profile.verifiedStudent)
        : Boolean(existing?.verifiedStudent),
  };
  authorCache.set(uid, next);
  notifySubscribers(uid, next);
}

export function clearAuthorProfileCache(): void {
  authorCache.clear();
  inflightFetches.clear();
}

async function fetchAuthorInfo(uid: string): Promise<LiveAuthorInfo | null> {
  if (!uid || !auth.currentUser) return null;
  const cached = authorCache.get(uid);
  if (cached) return cached;

  const existingPromise = inflightFetches.get(uid);
  if (existingPromise) return existingPromise;

  const promise = getDoc(doc(db, 'profiles', uid))
    .then((snap) => {
      if (!snap.exists()) return null;
      const d = snap.data() as StudentProfile;
      const info: LiveAuthorInfo = {
        uid,
        fullName: d.fullName || '',
        username: d.username || '',
        avatarUrl: d.avatarUrl || '',
        universityShort: d.universityShort || d.university,
        verifiedStudent: Boolean(d.verifiedStudent),
      };
      authorCache.set(uid, info);
      notifySubscribers(uid, info);
      return info;
    })
    .catch(() => null)
    .finally(() => {
      inflightFetches.delete(uid);
    });

  inflightFetches.set(uid, promise);
  return promise;
}

export function useLiveAuthorProfile(
  authorId?: string,
  skip?: boolean
): LiveAuthorInfo | null {
  const [info, setInfo] = useState<LiveAuthorInfo | null>(() =>
    authorId && !skip ? authorCache.get(authorId) ?? null : null
  );

  useEffect(() => {
    if (!authorId || skip) {
      setInfo(null);
      return;
    }

    const immediate = authorCache.get(authorId) ?? null;
    if (immediate) {
      setInfo(immediate);
    }

    const listener = (next: LiveAuthorInfo) => setInfo(next);
    let set = subscribers.get(authorId);
    if (!set) {
      set = new Set();
      subscribers.set(authorId, set);
    }
    set.add(listener);

    let cancelled = false;
    if (!immediate && auth.currentUser) {
      void fetchAuthorInfo(authorId).then((fetched) => {
        if (!cancelled && fetched) setInfo(fetched);
      });
    }

    return () => {
      cancelled = true;
      subscribers.get(authorId)?.delete(listener);
    };
  }, [authorId, skip]);

  return info;
}

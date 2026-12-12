/**
 * Central Firestore listener registry and full client-side user session cleanup.
 * Ensures every active Firestore onSnapshot listener is cleanly unsubscribed before
 * signOut() and all user-scoped localStorage, sessionStorage, and IndexedDB caches
 * are wiped so logged-out sessions never render cached private data or trigger
 * post-logout permission errors.
 */

type UnsubscribeFn = () => void;

const activeListeners = new Set<UnsubscribeFn>();

export function registerFirestoreListener(unsub: UnsubscribeFn): UnsubscribeFn {
  activeListeners.add(unsub);
  return () => {
    activeListeners.delete(unsub);
    try {
      unsub();
    } catch {
      // Ignore already-closed listener errors
    }
  };
}

export function unsubscribeAllFirestoreListeners(): void {
  const snapshot = Array.from(activeListeners);
  activeListeners.clear();
  for (const unsub of snapshot) {
    try {
      unsub();
    } catch {
      // Ignore listener teardown errors during logout
    }
  }
}

/** Non-user UI preference keys safe to preserve across logout */
const PRESERVED_LOCAL_KEYS = new Set<string>(['nigine_theme']);

function deleteIndexedDbByName(dbName: string): Promise<void> {
  return new Promise((resolve) => {
    if (typeof indexedDB === 'undefined') {
      resolve();
      return;
    }
    try {
      const req = indexedDB.deleteDatabase(dbName);
      req.onsuccess = () => resolve();
      req.onerror = () => resolve();
      req.onblocked = () => resolve();
      window.setTimeout(resolve, 1200);
    } catch {
      resolve();
    }
  });
}

export async function clearAllUserClientStorage(): Promise<void> {
  // 1. Clear all user-scoped localStorage entries (keeping only theme preference)
  if (typeof window !== 'undefined' && window.localStorage) {
    try {
      const keysToRemove: string[] = [];
      for (let i = 0; i < window.localStorage.length; i += 1) {
        const key = window.localStorage.key(i);
        if (key && !PRESERVED_LOCAL_KEYS.has(key)) {
          keysToRemove.push(key);
        }
      }
      for (const key of keysToRemove) {
        window.localStorage.removeItem(key);
      }
    } catch {
      // Ignore storage access errors in private browsing modes
    }
  }

  // 2. Clear all sessionStorage entries
  if (typeof window !== 'undefined' && window.sessionStorage) {
    try {
      window.sessionStorage.clear();
    } catch {
      // Ignore sessionStorage errors
    }
  }

  // 3. Clear Firebase Auth / Firestore / app IndexedDB caches belonging to the user
  if (typeof indexedDB !== 'undefined') {
    const dbNames = new Set<string>([
      'firebaseLocalStorageDb',
      'firebase-heartbeat-database',
      'firebase-installations-database',
    ]);

    try {
      const idbWithDatabases = indexedDB as IDBFactory & {
        databases?: () => Promise<Array<{ name?: string }>>;
      };
      if (typeof idbWithDatabases.databases === 'function') {
        const existing = await idbWithDatabases.databases();
        for (const info of existing) {
          if (info.name) {
            const lower = info.name.toLowerCase();
            if (
              lower.includes('firebase') ||
              lower.includes('firestore') ||
              lower.includes('nigine') ||
              lower.includes('enginehub')
            ) {
              dbNames.add(info.name);
            }
          }
        }
      }
    } catch {
      // Some browsers (e.g. Firefox) do not implement indexedDB.databases()
    }

    await Promise.all(Array.from(dbNames).map((name) => deleteIndexedDbByName(name)));
  }
}

export const WAS_SIGNED_IN_HINT_KEY = 'wasSignedIn';
export const CACHED_SESSION_KEY = 'nigine_cached_session_v1';

export interface CachedSessionHint {
  uid: string;
  profile: Record<string, unknown> | null;
  userPrivate: Record<string, unknown> | null;
  cachedAt: number;
}

export function getWasSignedInHint(): boolean {
  if (typeof window === 'undefined' || !window.localStorage) return false;
  try {
    return window.localStorage.getItem(WAS_SIGNED_IN_HINT_KEY) === 'true';
  } catch {
    return false;
  }
}

export function setWasSignedInHint(value: boolean): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    window.localStorage.setItem(WAS_SIGNED_IN_HINT_KEY, value ? 'true' : 'false');
  } catch {
    // Ignore storage quota/privacy mode errors
  }
}

export function readCachedSessionHint(): CachedSessionHint | null {
  if (typeof window === 'undefined' || !window.localStorage) return null;
  try {
    if (!getWasSignedInHint()) return null;
    const raw = window.localStorage.getItem(CACHED_SESSION_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as CachedSessionHint;
    if (!parsed || typeof parsed.uid !== 'string' || !parsed.uid) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function writeCachedSessionHint(
  uid: string,
  profile: Record<string, unknown> | null,
  userPrivate: Record<string, unknown> | null
): void {
  if (typeof window === 'undefined' || !window.localStorage || !uid) return;
  try {
    setWasSignedInHint(true);
    const payload: CachedSessionHint = {
      uid,
      profile,
      userPrivate,
      cachedAt: Date.now(),
    };
    window.localStorage.setItem(CACHED_SESSION_KEY, JSON.stringify(payload));
  } catch {
    // Ignore storage quota errors
  }
}

export function clearSessionHintCache(): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    window.localStorage.setItem(WAS_SIGNED_IN_HINT_KEY, 'false');
    window.localStorage.removeItem(CACHED_SESSION_KEY);
  } catch {
    // Ignore storage errors
  }
}

export const SESSION_EXPIRED_EVENT = 'nigine:session-expired';

export function emitSessionExpired(reason?: string): void {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(
    new CustomEvent(SESSION_EXPIRED_EVENT, {
      detail: { reason: reason || 'Your session expired. Please sign in again.' },
    })
  );
}

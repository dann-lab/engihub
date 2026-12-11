import { auth } from './firebase';

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error:', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

export function friendlyAuthError(code?: string, rawError?: unknown): string {
  if (code || rawError) {
    console.error('[Firebase Auth error]', code || 'unknown', rawError || '');
  }
  switch (code) {
    case 'auth/email-already-in-use':
      return 'An account with this email already exists. Try signing in instead.';
    case 'auth/invalid-email':
      return 'Enter a valid email address.';
    case 'auth/weak-password':
      return 'Choose a password with at least 6 characters.';
    case 'auth/user-not-found':
    case 'auth/wrong-password':
    case 'auth/invalid-credential':
      return 'Wrong email or password.';
    case 'auth/too-many-requests':
      return 'Too many attempts right now. Wait a few minutes and try again.';
    case 'auth/popup-closed-by-user':
      return 'Sign-in window was closed before completing.';
    case 'auth/popup-blocked':
      return 'Your browser blocked the sign-in popup. Allow popups or sign in with email.';
    case 'auth/unauthorized-domain':
      return 'This domain is not authorized in Firebase Auth yet. Add it under Firebase Console > Authentication > Settings > Authorized domains.';
    case 'auth/network-request-failed':
      return 'Check your internet and try again.';
    case 'auth/user-disabled':
      return 'This account has been disabled. Contact support.';
    default:
      return 'Something went wrong while signing in. Please try again.';
  }
}

export function friendlyFirestoreError(
  err: unknown,
  fallback = 'Could not save right now. Check your internet and try again.'
): string {
  const code = (err as { code?: string })?.code || '';
  const msg = err instanceof Error ? err.message : String(err || '');
  console.error('[Firestore error]', code || 'unknown', err);

  if (/username.*taken/i.test(msg)) {
    return 'That username is taken. Try another one.';
  }
  if (code === 'permission-denied' || /missing or insufficient permissions/i.test(msg)) {
    return 'Permission denied while accessing your account data. Please sign out and sign in again, or check Firebase rules.';
  }
  if (code === 'unavailable' || /offline|network/i.test(msg)) {
    return 'Check your internet and try again.';
  }
  if (code === 'already-exists') {
    return 'That record already exists. Try a different username.';
  }
  if (code === 'not-found') {
    return 'The requested record was not found. Refresh and try again.';
  }
  if (code === 'resource-exhausted') {
    return 'Service is temporarily busy. Please try again in a moment.';
  }
  return fallback;
}

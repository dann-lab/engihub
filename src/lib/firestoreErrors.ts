import {
  auth,
  firebaseConfigSource,
  firebasePublicConfig,
  firestoreDatabaseId,
} from './firebase';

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

export type AuthFlowStep =
  | 'authentication'
  | 'google-signin'
  | 'password-reset'
  | 'email-verification'
  | 'profile-read'
  | 'profile-create'
  | 'firestore';

export interface StructuredAppError {
  step: AuthFlowStep;
  code: string;
  rawMessage: string;
  friendlyMessage: string;
  isUnknown: boolean;
  needsNewTab?: boolean;
  path?: string;
}

export function isRunningInIframe(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return window.self !== window.top;
  } catch {
    return true;
  }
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
  console.error('[Firestore Error]', {
    projectId: firebasePublicConfig.projectId,
    databaseId: firestoreDatabaseId,
    configSource: firebaseConfigSource,
    ...errInfo,
  });
  throw new Error(JSON.stringify(errInfo));
}

/**
 * Classifies Firebase Auth errors with step-scoped console.error logging,
 * specific friendly messages, iframe/popup detection, and unknown-code flagging.
 */
export function mapAuthStepError(
  step: 'authentication' | 'google-signin' | 'password-reset' | 'email-verification',
  rawError: unknown
): StructuredAppError {
  const errObj = (rawError || {}) as {
    code?: string;
    message?: string;
    needsNewTab?: boolean;
  };
  const code = String(errObj.code || 'auth/unknown');
  const rawMessage =
    errObj.message || (rawError instanceof Error ? rawError.message : String(rawError || ''));
  const lower = rawMessage.toLowerCase();
  const inIframe = isRunningInIframe();

  console.error(`[Auth Step: ${step}]`, {
    code,
    message: rawMessage,
    configSource: firebaseConfigSource,
    projectId: firebasePublicConfig.projectId,
    authDomain: firebasePublicConfig.authDomain,
    inIframe,
    error: rawError,
  });

  if (errObj.needsNewTab) {
    return {
      step,
      code,
      rawMessage,
      friendlyMessage:
        'Google sign-in popup was blocked inside the embedded preview. Open the app in a new tab to sign in with Google, or use email and password below.',
      isUnknown: false,
      needsNewTab: true,
    };
  }

  switch (code) {
    case 'auth/email-already-in-use':
      return {
        step,
        code,
        rawMessage,
        friendlyMessage: 'An account with this email already exists. Try signing in instead.',
        isUnknown: false,
      };
    case 'auth/invalid-email':
      return {
        step,
        code,
        rawMessage,
        friendlyMessage: 'Enter a valid email address.',
        isUnknown: false,
      };
    case 'auth/weak-password':
      return {
        step,
        code,
        rawMessage,
        friendlyMessage: 'Choose a password with at least 6 characters.',
        isUnknown: false,
      };
    case 'auth/user-not-found':
    case 'auth/wrong-password':
    case 'auth/invalid-credential':
      return {
        step,
        code,
        rawMessage,
        friendlyMessage: 'Wrong email or password.',
        isUnknown: false,
      };
    case 'auth/too-many-requests':
      return {
        step,
        code,
        rawMessage,
        friendlyMessage: 'Too many attempts right now. Wait a few minutes and try again.',
        isUnknown: false,
      };
    case 'auth/popup-closed-by-user':
      return {
        step,
        code,
        rawMessage,
        friendlyMessage: inIframe
          ? 'Google sign-in window closed before finishing. Open the app in a new tab for reliable Google sign-in, or sign in with email.'
          : 'Sign-in window was closed before completing. Please try again.',
        isUnknown: false,
        needsNewTab: inIframe,
      };
    case 'auth/popup-blocked':
    case 'auth/cancelled-popup-request':
      return {
        step,
        code,
        rawMessage,
        friendlyMessage: inIframe
          ? 'The browser blocked the Google sign-in popup inside this preview frame. Open the app in a new tab to continue with Google, or sign in with email.'
          : 'Your browser blocked the sign-in popup. Allow popups for this site or sign in with email.',
        isUnknown: false,
        needsNewTab: inIframe,
      };
    case 'auth/web-storage-unsupported':
    case 'auth/operation-not-supported-in-this-environment':
      return {
        step,
        code,
        rawMessage,
        friendlyMessage:
          'This embedded frame restricts browser storage needed for Google sign-in. Open the app in a new tab or use email and password.',
        isUnknown: false,
        needsNewTab: true,
      };
    case 'auth/unauthorized-domain':
      return {
        step,
        code,
        rawMessage,
        friendlyMessage:
          'This domain is not authorized in Firebase Auth yet. Add it under Firebase Console > Authentication > Settings > Authorized domains.',
        isUnknown: false,
      };
    case 'auth/invalid-api-key':
    case 'auth/api-key-not-valid':
    case 'auth/api-key-not-valid.-please-pass-a-valid-api-key.':
    case 'auth/app-not-authorized':
      return {
        step,
        code,
        rawMessage,
        friendlyMessage:
          'Firebase configuration is invalid or missing. Check VITE_FIREBASE_* env vars or firebase-applet-config.json.',
        isUnknown: false,
      };
    case 'auth/operation-not-allowed':
      return {
        step,
        code,
        rawMessage,
        friendlyMessage:
          'This sign-in method is not enabled in Firebase Console yet. Enable Email/Password and Google under Authentication > Sign-in method.',
        isUnknown: false,
      };
    case 'auth/network-request-failed':
      return {
        step,
        code,
        rawMessage,
        friendlyMessage: inIframe && step === 'google-signin'
          ? 'Could not complete Google sign-in inside this embedded preview. Open the app in a new tab or sign in with email and password.'
          : 'Could not reach the sign-in server. Check your internet connection or disable any VPN/ad-blocker blocking Google Auth, then try again.',
        isUnknown: true,
        needsNewTab: inIframe && step === 'google-signin',
      };
    case 'auth/user-disabled':
      return {
        step,
        code,
        rawMessage,
        friendlyMessage: 'This account has been disabled. Contact support.',
        isUnknown: false,
      };
    case 'auth/expired-action-code':
      return {
        step,
        code,
        rawMessage,
        friendlyMessage: 'That verification link has expired. Request a new verification email below.',
        isUnknown: false,
      };
    case 'auth/invalid-action-code':
    case 'auth/user-mismatch':
      return {
        step,
        code,
        rawMessage,
        friendlyMessage:
          'That verification link is invalid or was already used. Sign in or request a new link below.',
        isUnknown: false,
      };
    case 'auth/unauthorized-continue-uri':
    case 'auth/invalid-continue-uri':
      return {
        step,
        code,
        rawMessage,
        friendlyMessage:
          'This domain is not authorized for email verification redirects yet. Add it under Firebase Console > Authentication > Settings > Authorized domains.',
        isUnknown: false,
      };
    default: {
      const iframeStorageIssue =
        step === 'google-signin' &&
        (inIframe ||
          lower.includes('storage') ||
          lower.includes('iframe') ||
          lower.includes('cross-origin') ||
          lower.includes('missing initial state'));

      if (iframeStorageIssue) {
        return {
          step,
          code,
          rawMessage,
          friendlyMessage:
            'Google sign-in could not complete inside the embedded preview. Open the app in a new tab to sign in with Google, or use email and password.',
          isUnknown: true,
          needsNewTab: true,
        };
      }

      return {
        step,
        code,
        rawMessage,
        friendlyMessage: 'Something went wrong while signing in. Please try again.',
        isUnknown: true,
      };
    }
  }
}

/**
 * Classifies Firestore errors after login (profile-read / profile-create / general writes),
 * explicitly logging projectId, databaseId, uid, and the exact path that was denied.
 */
export function mapFirestoreStepError(
  step: 'profile-read' | 'profile-create' | 'firestore',
  err: unknown,
  fallback = 'Could not access your account data right now. Check your internet and try again.',
  path?: string
): StructuredAppError {
  const code = String((err as { code?: string })?.code || 'firestore/unknown');
  const rawMessage = err instanceof Error ? err.message : String(err || '');
  const lower = rawMessage.toLowerCase();
  const uid = auth.currentUser?.uid || null;

  console.error(`[Firestore Step: ${step}]`, {
    code,
    message: rawMessage,
    uid,
    path: path || '(unspecified)',
    projectId: firebasePublicConfig.projectId || '(unset)',
    databaseId: firestoreDatabaseId,
    configSource: firebaseConfigSource,
    error: err,
  });

  if (/username.*taken/i.test(rawMessage)) {
    return {
      step,
      code: 'username-taken',
      rawMessage,
      friendlyMessage: 'That username is taken. Try another one.',
      isUnknown: false,
      path,
    };
  }

  if (code === 'permission-denied' || lower.includes('missing or insufficient permissions')) {
    return {
      step,
      code: 'permission-denied',
      rawMessage,
      friendlyMessage: `Firestore permission denied${path ? ` on ${path}` : ''} during ${step.replace(
        '-',
        ' '
      )} (project: ${firebasePublicConfig.projectId || 'unset'}, database: ${firestoreDatabaseId}, uid: ${
        uid || 'none'
      }).`,
      isUnknown: false,
      path,
    };
  }

  if (
    code === 'not-found' ||
    (lower.includes('database') && lower.includes('not found')) ||
    lower.includes('does not exist')
  ) {
    return {
      step,
      code: 'not-found',
      rawMessage,
      friendlyMessage: `Firestore database "${firestoreDatabaseId}" was not found in project "${
        firebasePublicConfig.projectId || 'unset'
      }". Check VITE_FIREBASE_DATABASE_ID or firebase-applet-config.json.`,
      isUnknown: false,
      path,
    };
  }

  if (code === 'unavailable' || lower.includes('offline') || lower.includes('network')) {
    return {
      step,
      code: 'unavailable',
      rawMessage,
      friendlyMessage: 'Check your internet connection and try again.',
      isUnknown: false,
      path,
    };
  }

  if (code === 'already-exists') {
    return {
      step,
      code,
      rawMessage,
      friendlyMessage: 'That record already exists. Try a different username.',
      isUnknown: false,
      path,
    };
  }

  if (code === 'resource-exhausted') {
    return {
      step,
      code,
      rawMessage,
      friendlyMessage: 'Database is temporarily busy. Please try again in a moment.',
      isUnknown: false,
      path,
    };
  }

  return {
    step,
    code,
    rawMessage,
    friendlyMessage: fallback,
    isUnknown: true,
    path,
  };
}

export function friendlyAuthError(code?: string, rawError?: unknown): string {
  const errObj =
    rawError && typeof rawError === 'object'
      ? rawError
      : { code: code || 'auth/unknown', message: '' };
  return mapAuthStepError('authentication', errObj).friendlyMessage;
}

export function friendlyFirestoreError(
  err: unknown,
  fallback = 'Could not save right now. Check your internet and try again.'
): string {
  return mapFirestoreStepError('firestore', err, fallback).friendlyMessage;
}

import { initializeApp, getApps, getApp } from 'firebase/app';
import { getAuth, GoogleAuthProvider } from 'firebase/auth';
import { getFirestore, doc, getDocFromServer } from 'firebase/firestore';
import { getStorage } from 'firebase/storage';

const env = import.meta.env;

/**
 * Normalize VITE_FIREBASE_STORAGE_BUCKET so both `.firebasestorage.app` and `.appspot.com`
 * work cleanly even if pasted with a `gs://` prefix or trailing slash. Never hardcodes a bucket.
 */
function normalizeStorageBucket(raw?: string): string {
  const cleaned = (raw || '')
    .trim()
    .replace(/^gs:\/\//i, '')
    .replace(/^https?:\/\/storage\.googleapis\.com\//i, '')
    .replace(/\/+$/, '');
  return cleaned;
}

export const storageBucketName = normalizeStorageBucket(env.VITE_FIREBASE_STORAGE_BUCKET);

const firebaseConfig = {
  apiKey: (env.VITE_FIREBASE_API_KEY || '').trim(),
  authDomain: (env.VITE_FIREBASE_AUTH_DOMAIN || '').trim(),
  projectId: (env.VITE_FIREBASE_PROJECT_ID || '').trim(),
  storageBucket: storageBucketName,
  messagingSenderId: (env.VITE_FIREBASE_MESSAGING_SENDER_ID || '').trim(),
  appId: (env.VITE_FIREBASE_APP_ID || '').trim(),
};

const rawDatabaseId = (env.VITE_FIREBASE_DATABASE_ID || '').trim();
export const firestoreDatabaseId =
  rawDatabaseId && rawDatabaseId !== '(default)' ? rawDatabaseId : '(default)';

export const isFirebaseConfigured = Boolean(firebaseConfig.apiKey && firebaseConfig.projectId);

export const firebasePublicConfig = {
  projectId: firebaseConfig.projectId,
  authDomain: firebaseConfig.authDomain,
  storageBucket: storageBucketName,
  databaseId: firestoreDatabaseId,
};

if (!isFirebaseConfigured) {
  console.error(
    'Firebase is not configured. Set VITE_FIREBASE_API_KEY, VITE_FIREBASE_AUTH_DOMAIN, VITE_FIREBASE_PROJECT_ID, VITE_FIREBASE_STORAGE_BUCKET, VITE_FIREBASE_MESSAGING_SENDER_ID, and VITE_FIREBASE_APP_ID.'
  );
}

export const app = getApps().length
  ? getApp()
  : initializeApp(
      isFirebaseConfigured
        ? firebaseConfig
        : {
            apiKey: 'unconfigured',
            authDomain: 'unconfigured.firebaseapp.com',
            projectId: 'unconfigured',
          }
    );

export const auth = getAuth(app);
export const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });

export const db =
  firestoreDatabaseId !== '(default)'
    ? getFirestore(app, firestoreDatabaseId)
    : getFirestore(app);

// Explicitly bind to gs://<VITE_FIREBASE_STORAGE_BUCKET> when provided (supports .firebasestorage.app and .appspot.com)
export const storage = storageBucketName
  ? getStorage(app, `gs://${storageBucketName}`)
  : getStorage(app);

export const ADMIN_EMAIL = 'danielolorunlana59@gmail.com';

async function testConnection() {
  if (!isFirebaseConfigured) return;
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Firestore appears offline. Verify your VITE_FIREBASE_* environment variables.');
    }
  }
}

testConnection();

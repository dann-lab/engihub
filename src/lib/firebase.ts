import { initializeApp, getApps, getApp, type FirebaseOptions } from 'firebase/app';
import { getAuth, GoogleAuthProvider } from 'firebase/auth';
import {
  getFirestore,
  initializeFirestore,
  doc,
  getDocFromServer,
  type Firestore,
} from 'firebase/firestore';
import { getStorage } from 'firebase/storage';

export type FirebaseConfigSource = 'env' | 'applet-file' | 'none';

interface RawAppletConfig {
  apiKey?: string;
  authDomain?: string;
  projectId?: string;
  storageBucket?: string;
  messagingSenderId?: string;
  appId?: string;
  firestoreDatabaseId?: string;
}

export interface LoadedFirebaseConfig {
  config: FirebaseOptions;
  databaseId: string;
  storageBucket: string;
  source: FirebaseConfigSource;
  isConfigured: boolean;
}

/**
 * Optional eager glob import of firebase-applet-config.json.
 * Never crashes at build or runtime if the file is absent (e.g. clean Netlify deploys)
 * and automatically provides the AI Studio preview config when VITE_FIREBASE_* vars are unset.
 */
const appletConfigModules = import.meta.glob('../../firebase-applet-config.json', {
  eager: true,
}) as Record<string, { default?: RawAppletConfig } | RawAppletConfig>;

function readAppletConfigFile(): RawAppletConfig {
  try {
    const entries = Object.values(appletConfigModules);
    if (entries.length === 0) return {};
    const mod = entries[0];
    const data = (mod && 'default' in mod ? mod.default : mod) as RawAppletConfig | undefined;
    return data && typeof data === 'object' ? data : {};
  } catch {
    return {};
  }
}

/**
 * Normalize storage bucket strings so both `.firebasestorage.app` and `.appspot.com`
 * work cleanly even if pasted with a `gs://` prefix or trailing slash.
 */
function normalizeStorageBucket(raw?: string): string {
  return (raw || '')
    .trim()
    .replace(/^gs:\/\//i, '')
    .replace(/^https?:\/\/storage\.googleapis\.com\//i, '')
    .replace(/\/+$/, '');
}

function cleanStr(value?: string): string {
  return typeof value === 'string' ? value.trim() : '';
}

/**
 * Single authoritative Firebase configuration loader used by Auth, Firestore, and Storage.
 * Priority:
 *  1. VITE_FIREBASE_* environment variables (Netlify / custom local .env)
 *  2. firebase-applet-config.json fallback (AI Studio preview / local workspace)
 * Database ID:
 *  - Uses VITE_FIREBASE_DATABASE_ID if set
 *  - Otherwise firestoreDatabaseId from firebase-applet-config.json (when using applet config or same project)
 *  - Otherwise "(default)"
 */
export function loadFirebaseConfig(): LoadedFirebaseConfig {
  const env = import.meta.env;
  const applet = readAppletConfigFile();

  const envApiKey = cleanStr(env.VITE_FIREBASE_API_KEY);
  const envAuthDomain = cleanStr(env.VITE_FIREBASE_AUTH_DOMAIN);
  const envProjectId = cleanStr(env.VITE_FIREBASE_PROJECT_ID);
  const envStorageBucket = normalizeStorageBucket(env.VITE_FIREBASE_STORAGE_BUCKET);
  const envMessagingSenderId = cleanStr(env.VITE_FIREBASE_MESSAGING_SENDER_ID);
  const envAppId = cleanStr(env.VITE_FIREBASE_APP_ID);
  const envDatabaseId = cleanStr(env.VITE_FIREBASE_DATABASE_ID);

  const hasEnvConfig = Boolean(envApiKey && envProjectId);

  const appletApiKey = cleanStr(applet.apiKey);
  const appletAuthDomain = cleanStr(applet.authDomain);
  const appletProjectId = cleanStr(applet.projectId);
  const appletStorageBucket = normalizeStorageBucket(applet.storageBucket);
  const appletMessagingSenderId = cleanStr(applet.messagingSenderId);
  const appletAppId = cleanStr(applet.appId);
  const appletDatabaseId = cleanStr(applet.firestoreDatabaseId);

  const hasAppletConfig = Boolean(appletApiKey && appletProjectId);

  if (hasEnvConfig) {
    const sameProjectAsApplet = Boolean(appletProjectId && envProjectId === appletProjectId);
    const resolvedDb =
      envDatabaseId ||
      (sameProjectAsApplet && appletDatabaseId ? appletDatabaseId : '') ||
      '(default)';

    return {
      config: {
        apiKey: envApiKey,
        authDomain: envAuthDomain || `${envProjectId}.firebaseapp.com`,
        projectId: envProjectId,
        storageBucket: envStorageBucket,
        messagingSenderId: envMessagingSenderId,
        appId: envAppId,
      },
      databaseId: resolvedDb === '(default)' ? '(default)' : resolvedDb,
      storageBucket: envStorageBucket,
      source: 'env',
      isConfigured: true,
    };
  }

  if (hasAppletConfig) {
    const resolvedDb = envDatabaseId || appletDatabaseId || '(default)';
    return {
      config: {
        apiKey: appletApiKey,
        authDomain: appletAuthDomain || `${appletProjectId}.firebaseapp.com`,
        projectId: appletProjectId,
        storageBucket: appletStorageBucket,
        messagingSenderId: appletMessagingSenderId,
        appId: appletAppId,
      },
      databaseId: resolvedDb === '(default)' ? '(default)' : resolvedDb,
      storageBucket: appletStorageBucket,
      source: 'applet-file',
      isConfigured: true,
    };
  }

  return {
    config: {
      apiKey: 'unconfigured',
      authDomain: 'unconfigured.firebaseapp.com',
      projectId: 'unconfigured',
    },
    databaseId: '(default)',
    storageBucket: '',
    source: 'none',
    isConfigured: false,
  };
}

const loaded = loadFirebaseConfig();

export const firebaseConfigSource: FirebaseConfigSource = loaded.source;
export const storageBucketName = loaded.storageBucket;
export const firestoreDatabaseId = loaded.databaseId;
export const isFirebaseConfigured = loaded.isConfigured;

export const firebasePublicConfig = {
  source: loaded.source,
  projectId: cleanStr(loaded.config.projectId),
  authDomain: cleanStr(loaded.config.authDomain),
  storageBucket: loaded.storageBucket,
  databaseId: loaded.databaseId,
};

if (!isFirebaseConfigured) {
  console.error(
    '[Firebase Config] No Firebase configuration found. Provide VITE_FIREBASE_* environment variables (Netlify) or firebase-applet-config.json (AI Studio preview).'
  );
} else {
  console.info('[Firebase] Active configuration', {
    source: firebaseConfigSource,
    projectId: firebasePublicConfig.projectId,
    databaseId: firestoreDatabaseId,
    storageBucket: storageBucketName || '(unset)',
  });
}

export const app = getApps().length ? getApp() : initializeApp(loaded.config);

export const auth = getAuth(app);
export const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });

function createFirestoreInstance(): Firestore {
  const settings = { experimentalAutoDetectLongPolling: true };
  try {
    return firestoreDatabaseId !== '(default)'
      ? initializeFirestore(app, settings, firestoreDatabaseId)
      : initializeFirestore(app, settings);
  } catch {
    return firestoreDatabaseId !== '(default)'
      ? getFirestore(app, firestoreDatabaseId)
      : getFirestore(app);
  }
}

export const db = createFirestoreInstance();

// Explicitly bind to gs://<bucket> when configured (supports .firebasestorage.app and .appspot.com)
export const storage = storageBucketName
  ? getStorage(app, `gs://${storageBucketName}`)
  : getStorage(app);

export const ADMIN_EMAIL = 'danielolorunlana59@gmail.com';

async function testConnection() {
  if (!isFirebaseConfigured) return;
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    const code = (error as { code?: string })?.code || '';
    const msg = error instanceof Error ? error.message : String(error || '');
    if (msg.includes('the client is offline')) {
      console.error('[Firebase] Firestore appears offline.', {
        configSource: firebaseConfigSource,
        projectId: firebasePublicConfig.projectId,
        databaseId: firestoreDatabaseId,
      });
    } else if (code === 'not-found' || /database .* not found/i.test(msg)) {
      console.error('[Firebase] Firestore database not found.', {
        configSource: firebaseConfigSource,
        projectId: firebasePublicConfig.projectId,
        databaseId: firestoreDatabaseId,
        code,
        message: msg,
      });
    }
  }
}

testConnection();

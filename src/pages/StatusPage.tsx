import React, { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Activity,
  CheckCircle2,
  Database,
  HardDrive,
  KeyRound,
  RefreshCw,
  Server,
  Shield,
  UserCheck,
  XCircle,
} from 'lucide-react';
import { doc, getDocFromServer } from 'firebase/firestore';
import {
  auth,
  db,
  firebasePublicConfig,
  firestoreDatabaseId,
  isFirebaseConfigured,
  storageBucketName,
} from '../lib/firebase';
import { apiGet } from '../lib/api';
import {
  isCloudinaryConfigured,
  runStorageDiagnosticsUploadTest,
} from '../lib/imageUtils';
import { useAuth } from '../context/AuthContext';

interface HealthApiResponse {
  ok: boolean;
  functionsReachable: boolean;
  aiKeyPresent: boolean;
  runtime: string;
  nodeVersion: string;
  endpoints?: string[];
  timestamp: string;
}

interface CheckResult {
  status: 'idle' | 'checking' | 'ok' | 'warn' | 'error';
  summary: string;
  detail: string;
}

export function StatusPage() {
  const { firebaseUser, isAdmin, loading } = useAuth();
  const [running, setRunning] = useState(false);
  const [lastChecked, setLastChecked] = useState<string>('');

  const [functionsCheck, setFunctionsCheck] = useState<CheckResult>({
    status: 'idle',
    summary: 'Waiting...',
    detail: '',
  });
  const [aiKeyCheck, setAiKeyCheck] = useState<CheckResult>({
    status: 'idle',
    summary: 'Waiting...',
    detail: '',
  });
  const [authCheck, setAuthCheck] = useState<CheckResult>({
    status: 'idle',
    summary: 'Waiting...',
    detail: '',
  });
  const [firestoreCheck, setFirestoreCheck] = useState<CheckResult>({
    status: 'idle',
    summary: 'Waiting...',
    detail: '',
  });
  const [storageCheck, setStorageCheck] = useState<CheckResult>({
    status: 'idle',
    summary: 'Waiting...',
    detail: '',
  });

  const runDiagnostics = useCallback(async () => {
    setRunning(true);

    // 1 & 2. Server Functions (/api/health) + AI key present
    setFunctionsCheck({ status: 'checking', summary: 'Pinging /api/health...', detail: '' });
    setAiKeyCheck({ status: 'checking', summary: 'Checking server env...', detail: '' });
    const t0 = performance.now();
    try {
      const health = await apiGet<HealthApiResponse>('health');
      const ms = Math.round(performance.now() - t0);
      setFunctionsCheck({
        status: health.ok ? 'ok' : 'error',
        summary: health.ok ? `Reachable (${ms} ms)` : 'Unhealthy response',
        detail: `Runtime: ${health.runtime} · Node ${health.nodeVersion}`,
      });
      setAiKeyCheck({
        status: health.aiKeyPresent ? 'ok' : 'error',
        summary: health.aiKeyPresent ? 'Present (Yes)' : 'Missing (No)',
        detail: health.aiKeyPresent
          ? 'GEMINI_API_KEY is configured server-side (value never exposed).'
          : 'Set GEMINI_API_KEY in Netlify Environment Variables (server-side, no VITE_ prefix).',
      });
    } catch (err) {
      console.error('[StatusPage] /api/health error:', err);
      setFunctionsCheck({
        status: 'error',
        summary: 'Unreachable',
        detail: err instanceof Error ? err.message : 'Could not reach /api/health.',
      });
      setAiKeyCheck({
        status: 'error',
        summary: 'Unknown (functions unreachable)',
        detail: 'Fix /api/* redirects in netlify.toml and public/_redirects first.',
      });
    }

    // 3. Firebase Auth connected
    if (!isFirebaseConfigured) {
      setAuthCheck({
        status: 'error',
        summary: 'Not configured',
        detail: 'Missing VITE_FIREBASE_API_KEY or VITE_FIREBASE_PROJECT_ID.',
      });
    } else if (auth.currentUser) {
      setAuthCheck({
        status: 'ok',
        summary: 'Connected',
        detail: `Project: ${firebasePublicConfig.projectId} · Signed in as ${auth.currentUser.email || auth.currentUser.uid}`,
      });
    } else {
      setAuthCheck({
        status: 'warn',
        summary: 'Initialized (no active user)',
        detail: `Auth domain: ${firebasePublicConfig.authDomain}`,
      });
    }

    // 4. Firestore reachable (live server round-trip on own user doc)
    setFirestoreCheck({ status: 'checking', summary: 'Querying Firestore...', detail: '' });
    const tFs = performance.now();
    try {
      const uid = auth.currentUser?.uid;
      if (!uid) throw new Error('Sign in required to run live Firestore check.');
      const snap = await getDocFromServer(doc(db, 'users', uid));
      const ms = Math.round(performance.now() - tFs);
      setFirestoreCheck({
        status: 'ok',
        summary: `Reachable (${ms} ms)`,
        detail: `Database ID: ${firestoreDatabaseId} · Private user doc ${snap.exists() ? 'found' : 'not created yet'}.`,
      });
    } catch (err) {
      const code = (err as { code?: string })?.code || '';
      console.error('[StatusPage] Firestore check error:', code, err);
      setFirestoreCheck({
        status: 'error',
        summary: code ? `Error (${code})` : 'Unreachable',
        detail: err instanceof Error ? err.message : 'Could not reach Firestore.',
      });
    }

    // 5. Firebase Storage live upload + delete test + Cloudinary fallback status
    setStorageCheck({
      status: 'checking',
      summary: 'Running upload + delete test...',
      detail: `Bucket: ${storageBucketName || '(not set)'}`,
    });
    const cloudReady = isCloudinaryConfigured();
    const probe = await runStorageDiagnosticsUploadTest();
    if (probe.ok) {
      setStorageCheck({
        status: 'ok',
        summary: `Upload & delete passed (${probe.latencyMs} ms)`,
        detail: `Bucket: ${probe.bucket} · Test JPEG uploaded to users/{uid}/_status_probe.jpg and deleted cleanly.${
          cloudReady ? ' · Cloudinary fallback also configured.' : ''
        }`,
      });
    } else {
      setStorageCheck({
        status: cloudReady ? 'warn' : 'error',
        summary: probe.errorCode ? `Failed (${probe.errorCode})` : 'Upload test failed',
        detail: `Bucket: ${probe.bucket} · ${probe.friendlyMessage || probe.errorMessage || 'Unknown error'}${
          probe.errorMessage ? ` [Raw: ${probe.errorMessage}]` : ''
        }${
          cloudReady
            ? ' · Cloudinary unsigned fallback is configured and will handle user uploads automatically.'
            : ' · Publish storage.rules, apply cors.json, or set Cloudinary fallback env vars.'
        }`,
      });
    }

    setLastChecked(new Date().toLocaleTimeString());
    setRunning(false);
  }, []);

  useEffect(() => {
    if (!loading && firebaseUser && isAdmin) {
      void runDiagnostics();
    }
  }, [loading, firebaseUser, isAdmin, runDiagnostics]);

  if (loading) {
    return (
      <div className="max-w-4xl mx-auto px-4 py-16 text-center text-sm text-slate-500">
        Checking permissions...
      </div>
    );
  }

  if (!firebaseUser || !isAdmin) {
    return (
      <div className="max-w-lg mx-auto px-4 py-20 text-center space-y-4">
        <Shield className="w-10 h-10 text-[#E85D04] mx-auto" />
        <h1 className="font-display font-bold text-2xl text-slate-950 dark:text-white">
          Admin Access Required
        </h1>
        <p className="text-sm text-slate-600 dark:text-slate-400">
          The <code className="font-mono">/status</code> diagnostics dashboard is restricted to platform administrators.
        </p>
        <Link
          to="/"
          className="inline-block rounded-lg bg-[#E85D04] px-5 py-2.5 text-xs font-semibold text-white"
        >
          Return Home
        </Link>
      </div>
    );
  }

  const cards = [
    { label: 'Server Functions (/api/health)', icon: Server, check: functionsCheck },
    { label: 'Server AI Key (GEMINI_API_KEY)', icon: KeyRound, check: aiKeyCheck },
    { label: 'Firebase Auth', icon: UserCheck, check: authCheck },
    { label: 'Firestore Reachable', icon: Database, check: firestoreCheck },
    { label: 'Firebase Storage (Live Upload + Delete)', icon: HardDrive, check: storageCheck },
  ];

  return (
    <div className="max-w-4xl mx-auto px-4 sm:px-6 py-10 space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 dark:border-slate-800 pb-5">
        <div>
          <p className="font-mono text-xs uppercase tracking-[0.16em] text-[#E85D04] inline-flex items-center gap-1.5">
            <Activity className="w-3.5 h-3.5" /> System Diagnostics
          </p>
          <h1 className="font-display font-extrabold text-2xl sm:text-3xl text-slate-950 dark:text-white mt-1">
            Platform Health &amp; Deployment Status
          </h1>
          <p className="text-xs text-slate-500 mt-1">
            Admin-only live verification of Netlify Functions, Firebase services, Storage bucket upload/delete, and active database ID.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <Link
            to="/admin"
            className="rounded-lg border border-slate-300 dark:border-slate-700 px-3.5 py-2 text-xs font-semibold hover:border-[#E85D04]"
          >
            Admin Console
          </Link>
          <button
            type="button"
            disabled={running}
            onClick={() => void runDiagnostics()}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#E85D04] px-4 py-2 text-xs font-semibold text-white hover:bg-[#d15203] disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${running ? 'animate-spin' : ''}`} />
            {running ? 'Running checks...' : 'Re-run Checks'}
          </button>
        </div>
      </div>

      {/* Active Config Summary */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#151B23] p-5 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 text-xs">
        <div>
          <span className="font-mono uppercase text-[10px] text-slate-500 block">
            Firestore Database ID
          </span>
          <span className="font-mono font-bold text-slate-950 dark:text-white break-all">
            {firestoreDatabaseId}
          </span>
        </div>
        <div>
          <span className="font-mono uppercase text-[10px] text-slate-500 block">
            Storage Bucket
          </span>
          <span className="font-mono font-bold text-slate-950 dark:text-white break-all">
            {storageBucketName || 'Not set'}
          </span>
        </div>
        <div>
          <span className="font-mono uppercase text-[10px] text-slate-500 block">
            Firebase Project ID
          </span>
          <span className="font-mono font-bold text-slate-950 dark:text-white break-all">
            {firebasePublicConfig.projectId || 'Not set'}
          </span>
        </div>
        <div>
          <span className="font-mono uppercase text-[10px] text-slate-500 block">
            Last Checked
          </span>
          <span className="font-mono font-bold text-slate-950 dark:text-white">
            {lastChecked || 'Running...'}
          </span>
        </div>
      </div>

      {/* Diagnostic Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {cards.map(({ label, icon: Icon, check }) => {
          const isOk = check.status === 'ok';
          const isErr = check.status === 'error';
          return (
            <div
              key={label}
              className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#151B23] p-5 space-y-2.5"
            >
              <div className="flex items-center justify-between gap-2">
                <div className="inline-flex items-center gap-2 text-xs font-semibold text-slate-700 dark:text-slate-300">
                  <Icon className="w-4 h-4 text-[#E85D04]" />
                  <span>{label}</span>
                </div>
                {isOk ? (
                  <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0" />
                ) : isErr ? (
                  <XCircle className="w-4 h-4 text-rose-500 shrink-0" />
                ) : (
                  <Activity className="w-4 h-4 text-amber-500 shrink-0" />
                )}
              </div>
              <p
                className={`font-display font-bold text-base ${
                  isOk
                    ? 'text-emerald-600 dark:text-emerald-400'
                    : isErr
                      ? 'text-rose-600 dark:text-rose-400'
                      : 'text-amber-600 dark:text-amber-400'
                }`}
              >
                {check.summary}
              </p>
              {check.detail && (
                <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed break-words">
                  {check.detail}
                </p>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}

export default StatusPage;

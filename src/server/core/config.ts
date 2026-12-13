import fs from 'node:fs';
import path from 'node:path';
import { ModelConfig } from './types';

export const MAX_BODY_BYTES = 4.2 * 1024 * 1024; // Comfortably below Vercel's 4.5 MB & Netlify's 6 MB caps
export const DAILY_AI_LIMIT_DEFAULT = 80;
export const HOURLY_BURST_LIMIT = 25;

interface FirebaseAppletJson {
  projectId?: string;
  firestoreDatabaseId?: string;
}

let cachedAppletJson: FirebaseAppletJson | null = null;

function readAppletConfigFile(): FirebaseAppletJson {
  if (cachedAppletJson) return cachedAppletJson;
  try {
    const candidates = [
      path.resolve(process.cwd(), 'firebase-applet-config.json'),
      path.resolve(process.cwd(), '..', 'firebase-applet-config.json'),
    ];
    for (const filePath of candidates) {
      if (fs.existsSync(filePath)) {
        const parsed = JSON.parse(fs.readFileSync(filePath, 'utf8')) as FirebaseAppletJson;
        cachedAppletJson = parsed || {};
        return cachedAppletJson;
      }
    }
  } catch {
    // Ignore file read errors in serverless edge environments
  }
  cachedAppletJson = {};
  return cachedAppletJson;
}

export function getModelConfig(): ModelConfig {
  const fast = (process.env.GEMINI_MODEL_FAST || '').trim() || 'gemini-4-hydrogen';
  const pro = (process.env.GEMINI_MODEL_PRO || '').trim() || fast;
  const tts = (process.env.GEMINI_MODEL_TTS || '').trim() || 'gemini-3.8-flash-lite-tts';
  const stt = (process.env.GEMINI_MODEL_STT || '').trim() || 'gemini-3.5-transcribe';
  const fallback = (process.env.GEMINI_MODEL_FALLBACK || '').trim() || 'gemini-3.5-flash-lite';
  return { pro, fast, tts, stt, fallback };
}

export function getGeminiApiKey(): string {
  return (process.env.GEMINI_API_KEY || '').trim();
}

export function getDailyAiLimit(): number {
  const raw = Number(process.env.AI_DAILY_LIMIT || DAILY_AI_LIMIT_DEFAULT);
  if (!Number.isFinite(raw) || raw < 1) return DAILY_AI_LIMIT_DEFAULT;
  return Math.min(Math.floor(raw), 500);
}

export function getServerFirebaseTarget(): { projectId: string; databaseId: string } {
  const fromFile = readAppletConfigFile();
  const projectId = (
    process.env.VITE_FIREBASE_PROJECT_ID ||
    process.env.FIREBASE_PROJECT_ID ||
    fromFile.projectId ||
    ''
  ).trim();
  const databaseId = (
    process.env.VITE_FIREBASE_DATABASE_ID ||
    process.env.FIREBASE_DATABASE_ID ||
    fromFile.firestoreDatabaseId ||
    '(default)'
  ).trim();
  return { projectId, databaseId };
}

export function detectRuntimeName(): string {
  if (process.env.VERCEL === '1' || process.env.VERCEL_ENV) return 'vercel-serverless';
  if (process.env.NETLIFY === 'true') return 'netlify-functions';
  return 'local-express';
}

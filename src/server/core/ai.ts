import { GoogleGenAI, GenerateContentParameters, GenerateContentResponse } from '@google/genai';
import { getGeminiApiKey, getModelConfig } from './config';

type GenerateArgs = Omit<GenerateContentParameters, 'model'>;

export function getAiClient(): GoogleGenAI {
  const apiKey = getGeminiApiKey();
  if (!apiKey) {
    const err = new Error('AI service is not configured yet. Please contact the site admin.') as Error & {
      statusCode?: number;
    };
    err.statusCode = 503;
    throw err;
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

export function getModelChain(preferPro = false): string[] {
  const models = getModelConfig();
  const raw = preferPro
    ? [models.pro, models.fast, models.fallback]
    : [models.fast, models.fallback];
  return Array.from(new Set(raw.filter(Boolean)));
}

function getErrStatus(err: unknown): number | undefined {
  const e = err as { status?: number; statusCode?: number; code?: number };
  if (typeof e?.status === 'number') return e.status;
  if (typeof e?.statusCode === 'number') return e.statusCode;
  if (typeof e?.code === 'number') return e.code;
  return undefined;
}

function isRetryableTransientError(err: unknown): boolean {
  const status = getErrStatus(err);
  if (status === 429 || (typeof status === 'number' && status >= 500)) return true;
  const msg = String((err as Error)?.message || '');
  return /429|500|502|503|504|overloaded|unavailable|rate limit|resource_exhausted|timeout|econnreset/i.test(
    msg
  );
}

async function callWithBackoff<T>(fn: () => Promise<T>, maxRetries = 2): Promise<T> {
  let lastErr: unknown;
  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    try {
      return await fn();
    } catch (err) {
      lastErr = err;
      if (attempt < maxRetries && isRetryableTransientError(err)) {
        const delayMs = 550 * Math.pow(2, attempt) + Math.floor(Math.random() * 220);
        await new Promise((r) => setTimeout(r, delayMs));
        continue;
      }
      throw err;
    }
  }
  throw lastErr;
}

export async function generateWithFallback(
  ai: GoogleGenAI,
  params: GenerateArgs,
  options: { preferPro?: boolean; retriesPerModel?: number } = {}
): Promise<GenerateContentResponse & { modelUsed?: string }> {
  const chain = getModelChain(Boolean(options.preferPro));
  const retries = options.retriesPerModel ?? 2;
  let lastErr: unknown;

  for (let i = 0; i < chain.length; i++) {
    const model = chain[i];
    try {
      const resp = await callWithBackoff(
        () => ai.models.generateContent({ ...params, model }),
        i === 0 ? retries : 1
      );
      return Object.assign(resp, { modelUsed: model });
    } catch (err) {
      lastErr = err;
      console.error(
        `[NIGINE AI] Model "${model}" failed (attempt ${i + 1}/${chain.length}):`,
        (err as Error)?.message || err
      );
    }
  }
  throw lastErr;
}

export async function generateStreamWithFallback(
  ai: GoogleGenAI,
  params: GenerateArgs,
  options: { preferPro?: boolean; retriesPerModel?: number } = {}
): Promise<AsyncIterable<{ text?: string }>> {
  const chain = getModelChain(Boolean(options.preferPro));
  const retries = options.retriesPerModel ?? 2;
  let lastErr: unknown;

  for (let i = 0; i < chain.length; i++) {
    const model = chain[i];
    try {
      return await callWithBackoff(
        () => ai.models.generateContentStream({ ...params, model }),
        i === 0 ? retries : 1
      );
    } catch (err) {
      lastErr = err;
      console.error(
        `[NIGINE AI] Stream model "${model}" failed (attempt ${i + 1}/${chain.length}):`,
        (err as Error)?.message || err
      );
    }
  }
  throw lastErr;
}

export function mapAiError(err: unknown): { status: number; json: Record<string, unknown> } {
  console.error('[NIGINE AI server error]', err);
  const status = getErrStatus(err);
  const message = (err as Error)?.message || '';

  if (status === 503 && message) {
    return { status: 503, json: { error: message } };
  }
  if (status === 429 || /429|resource_exhausted|quota/i.test(message)) {
    return { status: 429, json: { error: 'The AI is busy, try again in a moment.' } };
  }
  if (status === 400 || status === 403 || /api_key_invalid|permission_denied/i.test(message)) {
    return {
      status: 502,
      json: { error: 'AI service configuration issue. Please verify GEMINI_API_KEY and model names.' },
    };
  }
  return { status: 502, json: { error: 'The AI is busy, try again in a moment.' } };
}

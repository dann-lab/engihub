import { generateWithFallback, getAiClient } from './ai';
import {
  detectRuntimeName,
  getDailyAiLimit,
  getGeminiApiKey,
  getModelConfig,
  getServerFirebaseTarget,
} from './config';
import { CoreResponse, ParsedApiRequest } from './types';

interface ProbeCache {
  checkedAt: number;
  result: {
    attempted: boolean;
    ok: boolean;
    modelUsed: string;
    latencyMs: number;
    snippet: string;
    error?: string;
  };
}

let cachedProbe: ProbeCache | null = null;
const PROBE_TTL_MS = 60 * 1000;

async function runTinyGenerationProbe(forceFresh = false): Promise<ProbeCache['result']> {
  if (!getGeminiApiKey()) {
    return {
      attempted: false,
      ok: false,
      modelUsed: '',
      latencyMs: 0,
      snippet: '',
      error: 'GEMINI_API_KEY is not set on the server.',
    };
  }

  if (!forceFresh && cachedProbe && Date.now() - cachedProbe.checkedAt < PROBE_TTL_MS) {
    return cachedProbe.result;
  }

  const t0 = Date.now();
  try {
    const ai = getAiClient();
    const resp = await generateWithFallback(
      ai,
      {
        contents: 'Reply with exact text: NIGINE_OK',
      },
      { preferPro: false, retriesPerModel: 1 }
    );
    const snippet = String(resp.text || '').trim().slice(0, 80);
    const result: ProbeCache['result'] = {
      attempted: true,
      ok: Boolean(snippet),
      modelUsed: resp.modelUsed || getModelConfig().fast,
      latencyMs: Date.now() - t0,
      snippet,
    };
    cachedProbe = { checkedAt: Date.now(), result };
    return result;
  } catch (err) {
    const result: ProbeCache['result'] = {
      attempted: true,
      ok: false,
      modelUsed: getModelConfig().fast,
      latencyMs: Date.now() - t0,
      snippet: '',
      error: (err as Error)?.message || 'Test generation failed.',
    };
    cachedProbe = { checkedAt: Date.now(), result };
    return result;
  }
}

export async function handleHealth(req: ParsedApiRequest): Promise<CoreResponse> {
  const aiKeyPresent = Boolean(getGeminiApiKey());
  const models = getModelConfig();
  const { projectId, databaseId } = getServerFirebaseTarget();
  const isPingOnly = req.query.ping === '1' || req.body?.ping === true;
  const forceFresh = req.query.fresh === '1' || req.body?.fresh === true;

  const testGeneration = isPingOnly
    ? {
        attempted: false,
        ok: aiKeyPresent,
        modelUsed: models.fast,
        latencyMs: 0,
        snippet: 'Skipped on ping check',
      }
    : await runTinyGenerationProbe(forceFresh);

  return {
    status: 200,
    json: {
      ok: true,
      functionsReachable: true,
      aiKeyPresent,
      runtime: detectRuntimeName(),
      nodeVersion: process.version,
      dailyLimit: getDailyAiLimit(),
      models: {
        pro: models.pro,
        fast: models.fast,
        tts: models.tts,
        stt: models.stt,
        fallback: models.fallback,
      },
      firebaseTarget: {
        projectId: projectId || '(unset)',
        databaseId,
      },
      testGeneration,
      endpoints: [
        '/api/health',
        '/api/tutor',
        '/api/notes-explain',
        '/api/notes-chat',
        '/api/cbt-generate',
        '/api/siwes-match',
        '/api/logbook-help',
        '/api/help-notify',
      ],
      timestamp: new Date().toISOString(),
    },
  };
}

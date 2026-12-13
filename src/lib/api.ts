import { auth } from './firebase';
import { emitSessionExpired } from './sessionCleanup';

export type ApiEndpoint =
  | 'health'
  | 'tutor'
  | 'notes-explain'
  | 'notes-chat'
  | 'cbt-generate'
  | 'siwes-match'
  | 'logbook-help'
  | 'help-notify';

const MAX_CLIENT_PAYLOAD_BYTES = 4.2 * 1024 * 1024; // Comfortably below Vercel's 4.5 MB & Netlify's 6 MB caps

function buildUrl(endpoint: ApiEndpoint, queryParams?: Record<string, string>): string {
  const clean = endpoint.replace(/^\/+/, '');
  const base = `/api/${clean}`;
  if (!queryParams || Object.keys(queryParams).length === 0) return base;
  const search = new URLSearchParams(queryParams).toString();
  return search ? `${base}?${search}` : base;
}

async function getAuthHeaders(includeJson = true): Promise<Record<string, string>> {
  const headers: Record<string, string> = {};
  if (includeJson) {
    headers['Content-Type'] = 'application/json';
  }
  const currentUser = auth.currentUser;
  if (currentUser) {
    try {
      const token = await currentUser.getIdToken();
      if (token) {
        headers.Authorization = `Bearer ${token}`;
      }
    } catch (err: unknown) {
      const code = (err as { code?: string })?.code || '';
      console.error('[api] Failed to retrieve Firebase ID token:', code, err);
      if (
        code === 'auth/user-token-expired' ||
        code === 'auth/invalid-user-token' ||
        code === 'auth/user-disabled' ||
        code === 'auth/id-token-revoked'
      ) {
        emitSessionExpired('Your session expired. Please sign in again.');
      }
    }
  }
  return headers;
}

function shouldRetryStatus(status: number): boolean {
  return status === 429 || status >= 500;
}

async function sleepWithBackoff(attempt: number, signal?: AbortSignal): Promise<void> {
  const ms = 700 * Math.pow(2, attempt) + Math.floor(Math.random() * 250);
  await new Promise<void>((resolve, reject) => {
    const timer = window.setTimeout(resolve, ms);
    if (signal) {
      signal.addEventListener(
        'abort',
        () => {
          window.clearTimeout(timer);
          reject(new DOMException('Aborted', 'AbortError'));
        },
        { once: true }
      );
    }
  });
}

async function parseErrorResponse(res: Response, endpoint: string): Promise<string> {
  const contentType = res.headers.get('content-type') || '';
  let rawBody = '';
  try {
    rawBody = await res.text();
  } catch {
    rawBody = '';
  }

  console.error(`[api] ${endpoint} failed`, {
    status: res.status,
    contentType,
    body: rawBody.slice(0, 600),
  });

  if (contentType.includes('application/json') && rawBody) {
    try {
      const parsed = JSON.parse(rawBody) as { error?: string };
      if (parsed?.error) {
        return import.meta.env.DEV
          ? `${String(parsed.error)} [HTTP ${res.status}]`
          : String(parsed.error);
      }
    } catch {
      // fall through
    }
  }

  const bodyPreview = rawBody.replace(/\s+/g, ' ').trim().slice(0, 220);

  if (import.meta.env.DEV) {
    return `[HTTP ${res.status}] ${endpoint}: ${bodyPreview || 'Empty error response'}`;
  }

  if (contentType.includes('text/html')) {
    return `The AI service endpoint (${endpoint}) returned HTML instead of JSON (HTTP ${res.status}). Check Vercel/Netlify API routing.`;
  }
  if (res.status === 401) {
    return 'Please sign in to your account to use AI study features.';
  }
  if (res.status === 413) {
    return 'That file is too large to process in one piece (4.5 MB Vercel cap). Try a smaller file or paste text in sections.';
  }
  if (res.status === 429) {
    return 'The AI is busy right now or your daily study limit was reached. Try again in a moment.';
  }
  if (res.status >= 500) {
    return 'The AI is busy, try again in a moment.';
  }
  return `Request failed (${res.status})${bodyPreview ? `: ${bodyPreview}` : '. Please try again.'}`;
}

export async function apiGet<T = unknown>(
  endpoint: ApiEndpoint,
  signal?: AbortSignal,
  queryParams?: Record<string, string>
): Promise<T> {
  const url = buildUrl(endpoint, queryParams);
  const headers = await getAuthHeaders(false);
  const res = await fetch(url, { method: 'GET', headers, signal });

  const contentType = res.headers.get('content-type') || '';
  if (!res.ok || !contentType.includes('application/json')) {
    const msg = await parseErrorResponse(res, endpoint);
    throw new Error(msg);
  }
  return (await res.json()) as T;
}

export async function apiPost<T = unknown>(
  endpoint: ApiEndpoint,
  payload: Record<string, unknown>,
  signal?: AbortSignal,
  maxRetries = 2
): Promise<T> {
  const bodyStr = JSON.stringify(payload);
  if (new Blob([bodyStr]).size > MAX_CLIENT_PAYLOAD_BYTES) {
    throw new Error(
      'That upload is too large for a single request (max ~4.2 MB). Split the file into smaller parts or paste text.'
    );
  }

  const url = buildUrl(endpoint);
  let lastError: Error | null = null;

  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    try {
      const headers = await getAuthHeaders(true);
      const res = await fetch(url, {
        method: 'POST',
        headers,
        body: bodyStr,
        signal,
      });

      const contentType = res.headers.get('content-type') || '';

      if (!res.ok) {
        const msg = await parseErrorResponse(res, endpoint);
        const isQuotaMsg = /daily limit|hourly.*limit/i.test(msg);
        if (attempt < maxRetries && shouldRetryStatus(res.status) && !isQuotaMsg) {
          await sleepWithBackoff(attempt, signal);
          continue;
        }
        throw new Error(msg);
      }

      if (!contentType.includes('application/json')) {
        const msg = await parseErrorResponse(res, endpoint);
        throw new Error(msg);
      }

      return (await res.json()) as T;
    } catch (err) {
      if ((err as Error)?.name === 'AbortError') throw err;
      lastError = err instanceof Error ? err : new Error('The AI is busy, try again in a moment.');
      if (attempt < maxRetries && /Failed to fetch|NetworkError|load failed/i.test(lastError.message)) {
        await sleepWithBackoff(attempt, signal);
        continue;
      }
      throw lastError;
    }
  }

  throw lastError || new Error('The AI is busy, try again in a moment.');
}

export async function apiStream(
  endpoint: 'tutor' | 'notes-chat',
  payload: Record<string, unknown>,
  onChunk: (delta: string) => void,
  signal?: AbortSignal
): Promise<string> {
  const bodyStr = JSON.stringify(payload);
  if (new Blob([bodyStr]).size > MAX_CLIENT_PAYLOAD_BYTES) {
    throw new Error('Message payload is too large (max ~4.2 MB). Shorten the message and try again.');
  }

  const url = buildUrl(endpoint);
  let res: Response | null = null;

  for (let attempt = 0; attempt <= 1; attempt++) {
    const headers = await getAuthHeaders(true);
    res = await fetch(url, {
      method: 'POST',
      headers,
      body: bodyStr,
      signal,
    });

    if (!res.ok) {
      const msg = await parseErrorResponse(res, endpoint);
      const isQuotaMsg = /daily limit|hourly.*limit/i.test(msg);
      if (attempt < 1 && shouldRetryStatus(res.status) && !isQuotaMsg) {
        await sleepWithBackoff(attempt, signal);
        continue;
      }
      throw new Error(msg);
    }
    break;
  }

  if (!res) {
    throw new Error('The AI is busy, try again in a moment.');
  }

  const contentType = res.headers.get('content-type') || '';

  if (contentType.includes('text/html')) {
    const msg = await parseErrorResponse(res, endpoint);
    throw new Error(msg);
  }

  if (contentType.includes('application/json')) {
    const data = (await res.json()) as { error?: string; text?: string; content?: string; result?: string };
    if (data?.error) throw new Error(String(data.error));
    const text = String(data?.text || data?.content || data?.result || '');
    if (text) onChunk(text);
    return text;
  }

  if (!res.body) {
    const text = await res.text();
    if (text) onChunk(text);
    return text;
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  let fullText = '';

  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });

    const events = buffer.split('\n\n');
    buffer = events.pop() || '';

    for (const rawEvent of events) {
      const lines = rawEvent.split('\n');
      for (const line of lines) {
        if (!line.startsWith('data:')) continue;
        const dataStr = line.slice(5).trim();
        if (!dataStr || dataStr === '[DONE]') continue;
        try {
          const parsed = JSON.parse(dataStr) as { error?: string; chunk?: string; text?: string };
          if (parsed.error) {
            console.error(`[api] ${endpoint} SSE error:`, parsed.error);
            throw new Error(String(parsed.error));
          }
          const delta =
            typeof parsed.chunk === 'string'
              ? parsed.chunk
              : typeof parsed.text === 'string'
                ? parsed.text
                : '';
          if (delta) {
            fullText += delta;
            onChunk(delta);
          }
        } catch (err) {
          if (err instanceof Error && err.message !== 'Unexpected end of JSON input') {
            throw err;
          }
        }
      }
    }
  }

  return fullText;
}

import { auth } from './firebase';

export type AiAction = 'tutor' | 'notes' | 'notes-chat' | 'cbt' | 'siwes';

async function getAuthHeaders(): Promise<Record<string, string>> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };
  const currentUser = auth.currentUser;
  if (currentUser) {
    try {
      const token = await currentUser.getIdToken();
      if (token) {
        headers.Authorization = `Bearer ${token}`;
      }
    } catch {
      // Proceed without token if token fetch fails; server enforces rate limiting cleanly.
    }
  }
  return headers;
}

export async function postAi<T = unknown>(
  action: AiAction,
  payload: Record<string, unknown>,
  signal?: AbortSignal
): Promise<T> {
  const headers = await getAuthHeaders();
  const res = await fetch(`/api/ai/${action}`, {
    method: 'POST',
    headers,
    body: JSON.stringify(payload),
    signal,
  });

  if (!res.ok) {
    let message = `AI request failed (${res.status})`;
    try {
      const data = await res.json();
      if (data?.error) message = String(data.error);
    } catch {
      // fallback message
    }
    throw new Error(message);
  }

  return (await res.json()) as T;
}

export async function streamAi(
  action: 'tutor' | 'notes-chat',
  payload: Record<string, unknown>,
  onChunk: (delta: string) => void,
  signal?: AbortSignal
): Promise<string> {
  const headers = await getAuthHeaders();
  const res = await fetch(`/api/ai/${action}`, {
    method: 'POST',
    headers,
    body: JSON.stringify(payload),
    signal,
  });

  if (!res.ok) {
    let message = `AI request failed (${res.status})`;
    try {
      const data = await res.json();
      if (data?.error) message = String(data.error);
    } catch {
      // fallback message
    }
    throw new Error(message);
  }

  const contentType = res.headers.get('content-type') || '';

  // Handle non-streaming JSON fallback cleanly if proxy buffered response
  if (contentType.includes('application/json')) {
    const data = await res.json();
    const text = String(data?.text || data?.content || '');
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
          const parsed = JSON.parse(dataStr);
          if (parsed.error) {
            throw new Error(String(parsed.error));
          }
          const delta = typeof parsed.chunk === 'string' ? parsed.chunk : typeof parsed.text === 'string' ? parsed.text : '';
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

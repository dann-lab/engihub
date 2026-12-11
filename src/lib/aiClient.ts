import { apiPost, apiStream, ApiEndpoint } from './api';

export type AiAction = 'tutor' | 'notes' | 'notes-chat' | 'cbt' | 'siwes' | 'logbook';

function mapActionToEndpoint(action: AiAction, payload?: Record<string, unknown>): ApiEndpoint {
  switch (action) {
    case 'tutor':
      return 'tutor';
    case 'notes':
      return 'notes-explain';
    case 'notes-chat':
      return 'notes-chat';
    case 'cbt':
      return 'cbt-generate';
    case 'logbook':
      return 'logbook-help';
    case 'siwes':
      if (payload?.task === 'logbook') return 'logbook-help';
      return 'siwes-match';
    default:
      return 'tutor';
  }
}

export async function postAi<T = unknown>(
  action: AiAction,
  payload: Record<string, unknown>,
  signal?: AbortSignal
): Promise<T> {
  const endpoint = mapActionToEndpoint(action, payload);
  return apiPost<T>(endpoint, payload, signal);
}

export async function streamAi(
  action: 'tutor' | 'notes-chat',
  payload: Record<string, unknown>,
  onChunk: (delta: string) => void,
  signal?: AbortSignal
): Promise<string> {
  return apiStream(action, payload, onChunk, signal);
}

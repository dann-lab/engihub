export interface ParsedApiRequest {
  method: string;
  headers: Record<string, string>;
  query: Record<string, string>;
  body: Record<string, unknown>;
  authHeader: string;
}

export interface CoreResponse {
  status: number;
  json?: Record<string, unknown>;
  stream?: AsyncIterable<{ text?: string }>;
  headers?: Record<string, string>;
}

export interface ModelConfig {
  pro: string;
  fast: string;
  tts: string;
  stt: string;
  fallback: string;
}

export interface DecodedFirebaseUser {
  uid: string;
  email: string;
  rawToken: string;
}

export interface QuotaCheckOutcome {
  ok: boolean;
  status?: number;
  json?: Record<string, unknown>;
  user?: DecodedFirebaseUser;
  remainingDaily?: number;
  dailyLimit?: number;
}

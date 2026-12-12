import { jsonResponse } from './_shared/aiCore.mjs';

export function buildHealthPayload() {
  const aiKeyPresent = Boolean((process.env.GEMINI_API_KEY || '').trim());
  const runtime = process.env.NETLIFY === 'true' ? 'netlify-functions' : 'local-express';
  return {
    ok: true,
    functionsReachable: true,
    aiKeyPresent,
    runtime,
    nodeVersion: process.version,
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
  };
}

export default async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response(null, { status: 204 });
  }
  if (req.method !== 'GET' && req.method !== 'POST') {
    return jsonResponse({ error: 'Method not allowed.' }, 405);
  }
  return jsonResponse(buildHealthPayload(), 200);
};

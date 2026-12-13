import { generateWithFallback, getAiClient } from './ai';
import { fence } from './http';
import { authenticateAndRateLimit } from './quota';
import { CoreResponse, ParsedApiRequest } from './types';

export async function handleLogbookHelp(req: ParsedApiRequest): Promise<CoreResponse> {
  const gate = await authenticateAndRateLimit(req.authHeader, 'logbook-help');
  if (!gate.ok) {
    return { status: gate.status || 401, json: gate.json };
  }

  const body = req.body || {};
  const nestedPayload =
    body.payload && typeof body.payload === 'object' && !Array.isArray(body.payload)
      ? (body.payload as Record<string, unknown>)
      : {};
  const roughNotes = String(body.roughNotes || nestedPayload.roughNotes || '').trim();

  if (roughNotes.length < 5) {
    return { status: 400, json: { error: 'Enter your rough workshop or site notes first.' } };
  }

  const ai = getAiClient();
  const prompt = `Turn these rough daily/weekly SIWES site or workshop notes into a clear, technical, ITF-compliant SIWES logbook entry.
Include:
1. Summary of Tasks Performed (concise technical bullets)
2. Equipment, Tools & Standards Used
3. Engineering Principles Applied / Safety Precautions
4. Key Technical Lesson Learned

${fence(roughNotes, 'ROUGH STUDENT SITE NOTES', 6000)}`;

  const resp = await generateWithFallback(ai, { contents: prompt }, { preferPro: false });
  return {
    status: 200,
    json: { result: resp.text || '', remainingDaily: gate.remainingDaily },
  };
}

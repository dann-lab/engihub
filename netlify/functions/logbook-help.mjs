import {
  authenticateAndRateLimit,
  createPostHandler,
  fence,
  generateWithFallback,
  getAiClient,
} from './_shared/aiCore.mjs';

export async function executeLogbookHelp(body, authHeader) {
  const gate = authenticateAndRateLimit(authHeader);
  if (!gate.ok) return gate;

  const roughNotes = body?.roughNotes || body?.payload?.roughNotes || '';
  if (!roughNotes || String(roughNotes).trim().length < 5) {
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

  const resp = await generateWithFallback(ai, { contents: prompt });
  return { status: 200, json: { result: resp.text || '', remainingDaily: gate.remainingDaily } };
}

export default createPostHandler(executeLogbookHelp);

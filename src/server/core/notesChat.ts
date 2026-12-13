import { generateStreamWithFallback, getAiClient } from './ai';
import { fence } from './http';
import { authenticateAndRateLimit } from './quota';
import { CoreResponse, ParsedApiRequest } from './types';

export async function handleNotesChat(req: ParsedApiRequest): Promise<CoreResponse> {
  const gate = await authenticateAndRateLimit(req.authHeader, 'notes-chat');
  if (!gate.ok) {
    return { status: gate.status || 401, json: gate.json };
  }

  const body = req.body || {};
  const question = typeof body.question === 'string' ? body.question.trim() : '';
  const documentText = typeof body.documentText === 'string' ? body.documentText.trim() : '';
  const documentTitle =
    typeof body.documentTitle === 'string' ? body.documentTitle.trim() : 'Uploaded Note';
  const history = Array.isArray(body.history) ? body.history : [];

  if (!question || !documentText) {
    return { status: 400, json: { error: 'Question and note content are required.' } };
  }

  const ai = getAiClient();
  const transcript = history
    .slice(-6)
    .map((item) => {
      const m = (item || {}) as Record<string, unknown>;
      return `${m.role === 'assistant' ? 'Engi' : 'Student'}: ${String(m.content || '').slice(0, 800)}`;
    })
    .join('\n');

  const stream = await generateStreamWithFallback(
    ai,
    {
      contents: `${fence(documentText, `DOCUMENT: ${documentTitle.slice(0, 120)}`)}\n${
        transcript ? `Chat so far:\n${transcript}\n` : ''
      }${fence(question, 'STUDENT QUESTION')}`,
      config: {
        systemInstruction:
          'You are Engi answering strictly from the uploaded document provided. Always cite the section heading or page marker where you found the answer (e.g., "From Section 2..."). If the answer is not in the document, explicitly say: "I cannot find that in your uploaded note." Format math with KaTeX $...$ / $$...$$.',
      },
    },
    { preferPro: false }
  );

  return {
    status: 200,
    stream,
    json: { remainingDaily: gate.remainingDaily },
  };
}

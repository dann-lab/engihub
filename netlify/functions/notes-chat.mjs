import {
  authenticateAndRateLimit,
  createPostHandler,
  fence,
  generateStreamWithFallback,
  getAiClient,
} from './_shared/aiCore.mjs';

export async function executeNotesChat(body, authHeader) {
  const gate = authenticateAndRateLimit(authHeader);
  if (!gate.ok) return gate;

  const { question, documentText, documentTitle = 'Uploaded Note', history = [] } = body || {};
  if (!question || !documentText) {
    return { status: 400, json: { error: 'Question and note content are required.' } };
  }

  const ai = getAiClient();
  const transcript = (Array.isArray(history) ? history.slice(-6) : [])
    .map((m) => `${m.role === 'assistant' ? 'Engi' : 'Student'}: ${String(m.content || '').slice(0, 800)}`)
    .join('\n');

  const stream = await generateStreamWithFallback(ai, {
    contents: `${fence(documentText, `DOCUMENT: ${String(documentTitle).slice(0, 120)}`)}\n${
      transcript ? `Chat so far:\n${transcript}\n` : ''
    }${fence(question, 'STUDENT QUESTION')}`,
    config: {
      systemInstruction:
        'You are Engi answering strictly from the uploaded document provided. Always cite the section heading or page marker where you found the answer (e.g., "From Section 2..."). If the answer is not in the document, explicitly say: "I cannot find that in your uploaded note." Format math with KaTeX $...$ / $$...$$.',
    },
  });

  return { status: 200, stream, remainingDaily: gate.remainingDaily };
}

export default createPostHandler(executeNotesChat);

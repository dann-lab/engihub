import { Type } from '@google/genai';
import {
  authenticateAndRateLimit,
  createPostHandler,
  fence,
  generateWithFallback,
  getAiClient,
} from './_shared/aiCore.mjs';

const MAX_BASE64_CHARS = 4.4 * 1024 * 1024;

export async function executeNotesExplain(body, authHeader) {
  const gate = authenticateAndRateLimit(authHeader);
  if (!gate.ok) return gate;

  const { title = 'Lecture Notes', textChunk = '', fileBase64 = '', mimeType = '' } = body || {};
  if (!textChunk && !fileBase64) {
    return { status: 400, json: { error: 'Upload a file or paste note text to explain.' } };
  }

  const parts = [];
  if (fileBase64 && mimeType) {
    const cleanB64 = String(fileBase64).replace(/^data:[a-zA-Z0-9/+.-]+;base64,/, '');
    if (cleanB64.length > MAX_BASE64_CHARS) {
      return {
        status: 413,
        json: {
          error:
            'File is too large for a single upload (max ~3.2 MB for PDF/image OCR). Split the PDF or paste text chunks.',
        },
      };
    }
    parts.push({ inlineData: { mimeType: String(mimeType).slice(0, 80), data: cleanB64 } });
  }

  parts.push({
    text: `You are Engi inside NIGINE. Analyze this engineering study material ("${String(title).slice(0, 120)}") for a Nigerian university student.
If an image or PDF is attached, first perform careful OCR of all text and mathematical equations.
Return structured JSON with:
- extractedText: clean transcription of the key content (with page/section markers like [Section 1])
- summary: plain-language overview
- sections: array of { heading, explanation } explaining every part clearly
- glossary: array of { term, definition }
- formulaSheet: array of { name, latex, units } (only formulas present or directly derived from the note; never invent)
- likelyExamQuestions: array of 4–6 likely Nigerian university exam questions with short answer hints
- flashcards: array of 5–8 { front, back } study flashcards
${textChunk ? fence(textChunk, 'UPLOADED NOTE CHUNK') : ''}`,
  });

  const ai = getAiClient();
  const resp = await generateWithFallback(ai, {
    contents: { parts },
    config: {
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          extractedText: { type: Type.STRING },
          summary: { type: Type.STRING },
          sections: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                heading: { type: Type.STRING },
                explanation: { type: Type.STRING },
              },
              required: ['heading', 'explanation'],
            },
          },
          glossary: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                term: { type: Type.STRING },
                definition: { type: Type.STRING },
              },
              required: ['term', 'definition'],
            },
          },
          formulaSheet: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                name: { type: Type.STRING },
                latex: { type: Type.STRING },
                units: { type: Type.STRING },
              },
              required: ['name', 'latex', 'units'],
            },
          },
          likelyExamQuestions: {
            type: Type.ARRAY,
            items: { type: Type.STRING },
          },
          flashcards: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                front: { type: Type.STRING },
                back: { type: Type.STRING },
              },
              required: ['front', 'back'],
            },
          },
        },
        required: [
          'extractedText',
          'summary',
          'sections',
          'glossary',
          'formulaSheet',
          'likelyExamQuestions',
          'flashcards',
        ],
      },
    },
  });

  const parsed = JSON.parse(resp.text || '{}');
  return { status: 200, json: { ...parsed, remainingDaily: gate.remainingDaily } };
}

export default createPostHandler(executeNotesExplain);

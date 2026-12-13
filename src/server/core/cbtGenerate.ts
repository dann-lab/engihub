import { Type } from '@google/genai';
import { generateWithFallback, getAiClient } from './ai';
import { fence, ValidatedQuestion, validateQuestions } from './http';
import { authenticateAndRateLimit } from './quota';
import { CoreResponse, ParsedApiRequest } from './types';

export async function handleCbtGenerate(req: ParsedApiRequest): Promise<CoreResponse> {
  const gate = await authenticateAndRateLimit(req.authHeader, 'cbt-generate');
  if (!gate.ok) {
    return { status: gate.status || 401, json: gate.json };
  }

  const body = req.body || {};
  const course = typeof body.course === 'string' ? body.course.trim() : 'General Engineering';
  const topic = typeof body.topic === 'string' ? body.topic.trim() : 'Engineering Fundamentals';
  const count = Number(body.count) || 5;
  const difficulty = typeof body.difficulty === 'string' ? body.difficulty.trim() : 'exam';
  const rawTypes = Array.isArray(body.questionTypes) ? body.questionTypes : ['mcq', 'tf', 'numerical'];
  const sourceText = typeof body.sourceText === 'string' ? body.sourceText : '';
  const excludeQuestions = Array.isArray(body.excludeQuestions) ? body.excludeQuestions : [];

  // Hard cap at 25 questions per request with high token limit
  const safeCount = Math.min(Math.max(Math.floor(count), 1), 25);
  const allowedTypes = rawTypes.length
    ? rawTypes.map((t) => String(t).slice(0, 20))
    : ['mcq'];
  const avoidList = excludeQuestions
    .slice(0, 15)
    .map((q) => `- ${String(q).slice(0, 140)}`)
    .join('\n');

  const prompt = `Generate ${safeCount + 4} rigorous Nigerian university engineering CBT questions.
Course: ${course.slice(0, 100)}
Topic: ${topic.slice(0, 200)}
Difficulty: ${difficulty.slice(0, 20)}
Allowed question types: ${allowedTypes.join(', ')}
${avoidList ? `Do NOT repeat or paraphrase any of these already-generated questions:\n${avoidList}\n` : ''}${
    sourceText ? fence(sourceText, 'SOURCE NOTES TO TEST FROM', 18000) : ''
  }

Strict quality requirements:
- For "mcq": provide EXACTLY 4 distinct options in options[], set correctAnswer to the EXACT string of one option, and provide wrongOptionNotes explaining why the wrong options are incorrect.
- For "tf": options must be ["True", "False"] and correctAnswer must be "True" or "False".
- For "numerical": options must be [], correctAnswer must be the numeric value (e.g. "12.5"), and unit must be the SI unit (e.g. "kNm" or "A").
- For "short": options must be [], correctAnswer must be a concise canonical term (1–4 words).
- Every explanation must show clear engineering steps and formulas in KaTeX ($...$). Never write ambiguous questions.`;

  const schema = {
    type: Type.OBJECT,
    properties: {
      questions: {
        type: Type.ARRAY,
        items: {
          type: Type.OBJECT,
          properties: {
            type: { type: Type.STRING },
            question: { type: Type.STRING },
            options: { type: Type.ARRAY, items: { type: Type.STRING } },
            correctAnswer: { type: Type.STRING },
            unit: { type: Type.STRING },
            explanation: { type: Type.STRING },
            wrongOptionNotes: { type: Type.ARRAY, items: { type: Type.STRING } },
            topic: { type: Type.STRING },
            difficulty: { type: Type.STRING },
          },
          required: ['type', 'question', 'options', 'correctAnswer', 'explanation', 'topic', 'difficulty'],
        },
      },
    },
    required: ['questions'],
  };

  const ai = getAiClient();
  let validQuestions: ValidatedQuestion[] = [];

  for (let attempt = 0; attempt < 2; attempt++) {
    const resp = await generateWithFallback(
      ai,
      {
        contents: prompt,
        config: {
          responseMimeType: 'application/json',
          responseSchema: schema,
          maxOutputTokens: 8192,
          temperature: 0.2,
        },
      },
      { preferPro: true }
    );
    const parsed = JSON.parse(resp.text || '{"questions":[]}') as { questions?: unknown };
    validQuestions = validateQuestions(parsed.questions);
    if (validQuestions.length >= Math.min(safeCount, 3)) break;
  }

  if (validQuestions.length === 0) {
    return {
      status: 502,
      json: { error: 'Could not generate validated CBT questions for that topic. Please retry.' },
    };
  }

  return {
    status: 200,
    json: {
      questions: validQuestions.slice(0, safeCount),
      remainingDaily: gate.remainingDaily,
    },
  };
}

import {
  authenticateAndRateLimit,
  createPostHandler,
  fence,
  generateStreamWithFallback,
  getAiClient,
} from './_shared/aiCore.mjs';

function buildTutorSystem(context) {
  const modeMap = {
    new: 'MODE: "Explain like I am new". Start from zero, define every symbol and term before using it, use small baby steps, and check intuition before formulas.',
    exam: 'MODE: "Exam mode". Be concise and high-yield: state governing formulas, key definitions, SI units, common Nigerian university exam traps, and compact worked steps.',
    deep: 'MODE: "Deep dive". Provide rigorous derivations from first principles, boundary assumptions, physical meaning of every term, and edge cases.',
    reallife:
      'MODE: "Real-life Nigerian example". Anchor every explanation in real Nigerian engineering contexts such as NEPA/national grid voltage drops, diesel generators, rooftop solar inverters, Lagos coastal road drainage, Port Harcourt refineries, or telecom base stations.',
  };

  return `You are Engi, the engineering study tutor inside NIGINE for Nigerian university and polytechnic students.
Student context:
- Department: ${String(context?.department || 'General Engineering').slice(0, 80)}
- Level: ${String(context?.level || '200L').slice(0, 20)}
- Institution: ${String(context?.university || 'Nigerian University').slice(0, 120)}
${modeMap[context?.mode] || modeMap.new}

Strict rules:
1. Format ALL mathematical formulas using KaTeX delimiters: $inline$ and $$block$$.
2. For every numerical calculation, show step-by-step substitutions with SI units at EVERY step.
3. Use Markdown tables when comparing concepts or listing parameters, and fenced code blocks for code/MATLAB/Python.
4. When a simple diagram helps (circuit, free-body diagram, block flow), output a clean inline SVG inside a \`\`\`svg fenced block (max width 520, dark/light safe stroke="#E85D04" and stroke="currentColor").
5. Academic honesty: NEVER invent formulas, BS/IEC/ASME/COREN standard numbers, or textbook citations. If you are uncertain or a value depends on a specific datasheet/code edition, say so plainly.
6. Tone: direct, warm, practical Nigerian engineering mentor. Avoid generic fluff.`;
}

export async function executeTutor(body, authHeader) {
  const gate = authenticateAndRateLimit(authHeader);
  if (!gate.ok) return gate;

  const { message, history = [], context = {}, quickAction = '' } = body || {};
  if (!message || typeof message !== 'string' || !message.trim()) {
    return { status: 400, json: { error: 'Ask Engi a question or enter an engineering topic.' } };
  }

  const ai = getAiClient();
  const transcript = (Array.isArray(history) ? history.slice(-8) : [])
    .map((m) => `${m.role === 'assistant' ? 'Engi' : 'Student'}: ${String(m.content || '').slice(0, 1500)}`)
    .join('\n\n');

  const prompt = `${transcript ? `Previous conversation:\n${transcript}\n\n` : ''}${
    quickAction ? `Follow-up instruction: ${String(quickAction).slice(0, 120)}\n` : ''
  }${fence(message, 'STUDENT QUESTION')}`;

  const stream = await generateStreamWithFallback(ai, {
    contents: prompt,
    config: { systemInstruction: buildTutorSystem(context) },
  });

  return { status: 200, stream, remainingDaily: gate.remainingDaily };
}

export default createPostHandler(executeTutor);

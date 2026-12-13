import { generateWithFallback, getAiClient } from './ai';
import { fence } from './http';
import { authenticateAndRateLimit } from './quota';
import { CoreResponse, ParsedApiRequest } from './types';

export async function handleSiwesMatch(req: ParsedApiRequest): Promise<CoreResponse> {
  const gate = await authenticateAndRateLimit(req.authHeader, 'siwes-match');
  if (!gate.ok) {
    return { status: gate.status || 401, json: gate.json };
  }

  const body = req.body || {};
  const task = typeof body.task === 'string' ? body.task : 'letter';
  const payload =
    body.payload && typeof body.payload === 'object' && !Array.isArray(body.payload)
      ? (body.payload as Record<string, unknown>)
      : {};

  const ai = getAiClient();

  if (task === 'letter') {
    const prompt = `Write a realistic, warm, concise Nigerian SIWES Industrial Training application letter (plain text, no placeholder brackets left unfilled if data is supplied).
Student Name: ${String(payload.fullName || 'Engineering Student').slice(0, 80)}
University: ${String(payload.university || 'Nigerian University').slice(0, 120)}
Discipline & Level: ${String(payload.discipline || 'Engineering').slice(0, 80)}, ${String(
      payload.level || '400L'
    ).slice(0, 20)}
Target Company: ${String(payload.companyName || 'Engineering Firm').slice(0, 120)}
Duration / Availability: ${String(payload.availability || '6 months SIWES').slice(0, 80)}
Relevant Skills / Projects: ${String(payload.skills || 'CAD, lab instrumentation, teamwork').slice(0, 400)}

Write in crisp, natural Nigerian formal English. Do not use buzzwords like "elevate", "seamless", or "cutting-edge".`;

    const resp = await generateWithFallback(ai, { contents: prompt }, { preferPro: false });
    return {
      status: 200,
      json: { result: resp.text || '', remainingDaily: gate.remainingDaily },
    };
  }

  if (task === 'interview') {
    const prompt = `Act as a Nigerian senior engineer interviewing a ${String(
      payload.level || '400L'
    ).slice(0, 20)} ${String(payload.discipline || 'Engineering').slice(
      0,
      80
    )} student for a SIWES placement at ${String(
      payload.companyName || 'a Nigerian engineering company'
    ).slice(0, 120)}.
${
  payload.studentAnswer
    ? `The student answered: ${fence(
        payload.studentAnswer,
        'STUDENT ANSWER',
        4000
      )}\nGive brief, honest feedback (what was strong, what to tighten) and ask the next realistic technical or safety question.`
    : 'Start the mock interview with a brief welcome and ask Question 1 (mix technical fundamentals, safety, and practical attitude).'
}`;

    const resp = await generateWithFallback(ai, { contents: prompt }, { preferPro: false });
    return {
      status: 200,
      json: { result: resp.text || '', remainingDaily: gate.remainingDaily },
    };
  }

  if (task === 'match') {
    const prompt = `Give a short, practical SIWES placement readiness checklist for a Nigerian ${String(
      payload.discipline || 'Engineering'
    ).slice(0, 80)} student (${String(payload.level || '400L').slice(0, 20)}) looking in ${String(
      payload.state || 'Lagos'
    ).slice(0, 60)}.
Mention 3 realistic industry sectors to target, 3 core practical skills to highlight on a student CV, and 2 ITF documentation tips. Keep it direct and grounded — do not invent job openings or contact emails.`;

    const resp = await generateWithFallback(ai, { contents: prompt }, { preferPro: false });
    return {
      status: 200,
      json: { result: resp.text || '', remainingDaily: gate.remainingDaily },
    };
  }

  return { status: 400, json: { error: 'Unknown SIWES task.' } };
}

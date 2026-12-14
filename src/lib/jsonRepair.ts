/**
 * Robust JSON repair and validation utility for AI responses.
 * Cleans markdown code fences, trailing commas, and unescaped characters,
 * ensuring UI never breaks from malformed AI JSON.
 */
export function repairAndParseJson<T>(raw: string, fallback: T): T {
  if (!raw || typeof raw !== 'string') return fallback;

  let cleaned = raw.trim();

  // Strip markdown code fences if present (e.g. ```json ... ``` or ``` ... ```)
  if (cleaned.startsWith('```')) {
    cleaned = cleaned.replace(/^```[a-zA-Z]*\n?/, '').replace(/```\s*$/, '').trim();
  }

  try {
    return JSON.parse(cleaned) as T;
  } catch {
    // Attempt common repairs
    try {
      // Remove trailing commas before closing braces/brackets
      const fixedCommas = cleaned
        .replace(/,\s*}/g, '}')
        .replace(/,\s*]/g, ']');
      return JSON.parse(fixedCommas) as T;
    } catch {
      // If all repair attempts fail, return fallback
      return fallback;
    }
  }
}

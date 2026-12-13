import {
  getDailyAiLimit,
  getServerFirebaseTarget,
  HOURLY_BURST_LIMIT,
} from './config';
import { DecodedFirebaseUser, QuotaCheckOutcome } from './types';

interface MemoryBucket {
  h: number;
  hReset: number;
  d: number;
  dayKey: string;
}

const memoryBuckets = new Map<string, MemoryBucket>();

function getUtcDayKey(): string {
  return new Date().toISOString().slice(0, 10);
}

export function decodeFirebaseUser(authHeader: string): DecodedFirebaseUser | null {
  if (!authHeader || !authHeader.startsWith('Bearer ')) return null;
  const rawToken = authHeader.slice(7).trim();
  const parts = rawToken.split('.');
  if (parts.length !== 3) return null;

  try {
    const payload = JSON.parse(Buffer.from(parts[1], 'base64url').toString('utf8')) as {
      sub?: string;
      user_id?: string;
      email?: string;
      exp?: number;
      aud?: string;
    };
    const now = Math.floor(Date.now() / 1000);
    if (!payload.sub || !payload.exp || payload.exp < now) return null;

    const { projectId } = getServerFirebaseTarget();
    if (projectId && payload.aud && payload.aud !== projectId) return null;

    const uid = String(payload.user_id || payload.sub);
    if (!/^[a-zA-Z0-9_-]{4,128}$/.test(uid)) return null;

    return {
      uid,
      email: String(payload.email || ''),
      rawToken,
    };
  } catch {
    return null;
  }
}

function checkMemoryBurst(uid: string): { ok: boolean; countToday: number; message?: string } {
  const now = Date.now();
  const hourMs = 3600 * 1000;
  const dayKey = getUtcDayKey();
  let rec = memoryBuckets.get(uid);

  if (!rec) {
    rec = { h: 0, hReset: now + hourMs, d: 0, dayKey };
    memoryBuckets.set(uid, rec);
  }
  if (now > rec.hReset) {
    rec.h = 0;
    rec.hReset = now + hourMs;
  }
  if (rec.dayKey !== dayKey) {
    rec.d = 0;
    rec.dayKey = dayKey;
  }
  if (rec.h >= HOURLY_BURST_LIMIT) {
    return {
      ok: false,
      countToday: rec.d,
      message: `Hourly AI study limit reached (${HOURLY_BURST_LIMIT}/hr). Take a quick break and try again soon.`,
    };
  }
  rec.h += 1;
  rec.d += 1;
  return { ok: true, countToday: rec.d };
}

/**
 * Verifies the Firebase ID token against Firestore REST API and enforces a persistent
 * per-user daily AI counter in `aiUsage/{uid}_{yyyy-mm-dd}` using the user's own Bearer token
 * and `firestore.rules`. Falls back to in-memory counter on transient network failure,
 * while strictly rejecting 401/unauthenticated tokens.
 */
export async function authenticateAndRateLimit(
  authHeader: string,
  action = 'ai'
): Promise<QuotaCheckOutcome> {
  const user = decodeFirebaseUser(authHeader);
  if (!user) {
    return {
      ok: false,
      status: 401,
      json: { error: 'Please sign in to your NIGINE account to use AI study tools.' },
    };
  }

  const dailyLimit = getDailyAiLimit();
  const burst = checkMemoryBurst(user.uid);
  if (!burst.ok) {
    return {
      ok: false,
      status: 429,
      json: {
        error: burst.message,
        remainingDaily: Math.max(0, dailyLimit - burst.countToday),
        dailyLimit,
      },
    };
  }

  const { projectId, databaseId } = getServerFirebaseTarget();
  if (!projectId) {
    const remaining = Math.max(0, dailyLimit - burst.countToday);
    if (burst.countToday > dailyLimit) {
      return {
        ok: false,
        status: 429,
        json: {
          error: `Daily limit reached (${dailyLimit} AI requests/day). Your study quota resets tomorrow.`,
          remainingDaily: 0,
          dailyLimit,
        },
      };
    }
    return { ok: true, user, remainingDaily: remaining, dailyLimit };
  }

  const dayKey = getUtcDayKey();
  const docId = `${user.uid}_${dayKey}`;
  const dbSegment = databaseId || '(default)';
  const docName = `projects/${projectId}/databases/${dbSegment}/documents/aiUsage/${docId}`;
  const baseUrl = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(
    projectId
  )}/databases/${encodeURIComponent(dbSegment)}/documents`;

  try {
    const getRes = await fetch(`${baseUrl}/aiUsage/${encodeURIComponent(docId)}`, {
      method: 'GET',
      headers: { Authorization: `Bearer ${user.rawToken}` },
      signal: AbortSignal.timeout(4000),
    });

    if (getRes.status === 401) {
      return {
        ok: false,
        status: 401,
        json: { error: 'Your sign-in session expired or could not be verified. Sign in again.' },
      };
    }

    const nowIso = new Date().toISOString();
    let currentCount = 0;

    if (getRes.ok) {
      const existingDoc = (await getRes.json()) as {
        fields?: { count?: { integerValue?: string } };
      };
      currentCount = Number(existingDoc.fields?.count?.integerValue || 0);
      if (currentCount >= dailyLimit) {
        return {
          ok: false,
          status: 429,
          json: {
            error: `Daily limit reached (${dailyLimit} AI requests/day). Your study quota resets tomorrow.`,
            remainingDaily: 0,
            dailyLimit,
          },
        };
      }

      // Atomic increment via Firestore REST commit
      const commitRes = await fetch(`${baseUrl}:commit`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${user.rawToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          writes: [
            {
              update: {
                name: docName,
                fields: {
                  uid: { stringValue: user.uid },
                  date: { stringValue: dayKey },
                  lastAction: { stringValue: action.slice(0, 40) },
                  updatedAt: { stringValue: nowIso },
                },
              },
              updateMask: { fieldPaths: ['uid', 'date', 'lastAction', 'updatedAt'] },
              updateTransforms: [{ fieldPath: 'count', increment: { integerValue: '1' } }],
            },
          ],
        }),
        signal: AbortSignal.timeout(4000),
      });

      if (commitRes.status === 401) {
        return {
          ok: false,
          status: 401,
          json: { error: 'Your sign-in session expired. Please sign in again.' },
        };
      }
      if (!commitRes.ok) {
        const errBody = await commitRes.text().catch(() => '');
        console.error('[NIGINE Quota] Firestore commit update error:', commitRes.status, errBody.slice(0, 300));
      }

      const nextCount = currentCount + 1;
      return {
        ok: true,
        user,
        remainingDaily: Math.max(0, dailyLimit - nextCount),
        dailyLimit,
      };
    }

    if (getRes.status === 404) {
      const createRes = await fetch(`${baseUrl}:commit`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${user.rawToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          writes: [
            {
              update: {
                name: docName,
                fields: {
                  uid: { stringValue: user.uid },
                  date: { stringValue: dayKey },
                  count: { integerValue: '1' },
                  lastAction: { stringValue: action.slice(0, 40) },
                  updatedAt: { stringValue: nowIso },
                },
              },
              currentDocument: { exists: false },
            },
          ],
        }),
        signal: AbortSignal.timeout(4000),
      });

      if (createRes.status === 401) {
        return {
          ok: false,
          status: 401,
          json: { error: 'Your sign-in session expired. Please sign in again.' },
        };
      }
      if (!createRes.ok) {
        const errBody = await createRes.text().catch(() => '');
        console.error('[NIGINE Quota] Firestore create counter error:', createRes.status, errBody.slice(0, 300));
      }

      return {
        ok: true,
        user,
        remainingDaily: Math.max(0, dailyLimit - 1),
        dailyLimit,
      };
    }

    const errText = await getRes.text().catch(() => '');
    console.error('[NIGINE Quota] Unexpected Firestore status:', getRes.status, errText.slice(0, 300));
  } catch (err) {
    console.error('[NIGINE Quota] Firestore counter fallback to memory:', (err as Error)?.message || err);
  }

  if (burst.countToday > dailyLimit) {
    return {
      ok: false,
      status: 429,
      json: {
        error: `Daily limit reached (${dailyLimit} AI requests/day). Your study quota resets tomorrow.`,
        remainingDaily: 0,
        dailyLimit,
      },
    };
  }
  return {
    ok: true,
    user,
    remainingDaily: Math.max(0, dailyLimit - burst.countToday),
    dailyLimit,
  };
}

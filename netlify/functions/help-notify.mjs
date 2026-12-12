import { decodeFirebaseUser, jsonResponse, parseJsonRequest } from './_shared/aiCore.mjs';

export async function executeHelpNotify(body = {}, authHeader = '') {
  const user = decodeFirebaseUser(authHeader);
  if (!user) {
    return { status: 401, json: { ok: false, error: 'Authentication required.' } };
  }

  const ticketNumber = String(body.ticketNumber || '').trim().slice(0, 32);
  const category = String(body.category || 'other').trim().slice(0, 40);
  const subject = String(body.subject || '').trim().slice(0, 160);
  const message = String(body.message || '').trim().slice(0, 2000);
  const senderName = String(body.senderName || 'Student').trim().slice(0, 100);
  const senderEmail = String(body.senderEmail || user.email || '').trim().slice(0, 160);
  const university = String(body.university || '').trim().slice(0, 140);

  if (!ticketNumber || !subject || !message) {
    return { status: 400, json: { ok: false, error: 'Missing ticket details.' } };
  }

  const resendKey = (process.env.RESEND_API_KEY || '').trim();
  const notifyTo = (
    process.env.HELP_DESK_NOTIFY_EMAIL ||
    process.env.ADMIN_EMAIL ||
    'danielolorunlana59@gmail.com'
  ).trim();
  const fromEmail = (process.env.HELP_DESK_FROM_EMAIL || 'NIGINE Help Desk <onboarding@resend.dev>').trim();

  if (!resendKey) {
    return {
      status: 200,
      json: {
        ok: true,
        emailed: false,
        reason: 'Email relay not configured; ticket is stored in Firestore Admin Inbox.',
      },
    };
  }

  try {
    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${resendKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        from: fromEmail,
        to: [notifyTo],
        reply_to: senderEmail || undefined,
        subject: `[NIGINE Help Desk ${ticketNumber}] ${subject}`,
        text: [
          `New NIGINE Help Desk Ticket ${ticketNumber}`,
          `Category: ${category}`,
          `From: ${senderName} (${senderEmail || user.uid})`,
          university ? `University: ${university}` : null,
          '',
          message,
        ]
          .filter(Boolean)
          .join('\n'),
      }),
    });

    if (!res.ok) {
      const errText = await res.text().catch(() => '');
      console.error('[help-notify] Resend email error:', res.status, errText.slice(0, 200));
      return { status: 200, json: { ok: true, emailed: false } };
    }

    return { status: 200, json: { ok: true, emailed: true } };
  } catch (err) {
    console.error('[help-notify] Email request failed:', err);
    return { status: 200, json: { ok: true, emailed: false } };
  }
}

export default async (req) => {
  if (req.method === 'OPTIONS') return new Response(null, { status: 204 });
  if (req.method !== 'POST') return jsonResponse({ error: 'Method not allowed.' }, 405);

  const parsed = await parseJsonRequest(req);
  if (!parsed.ok) return jsonResponse({ error: parsed.error }, parsed.status);

  const authHeader = req.headers.get('authorization') || '';
  const outcome = await executeHelpNotify(parsed.body, authHeader);
  return jsonResponse(outcome.json, outcome.status);
};

/**
 * Pluggable server-side email confirmation utility supporting Resend & Brevo REST APIs.
 */

export interface EmailPayload {
  to: string;
  subject: string;
  htmlContent: string;
  textContent?: string;
}

export async function sendServerEmail(payload: EmailPayload): Promise<{ success: boolean; error?: string }> {
  const provider = process.env.EMAIL_PROVIDER || 'resend';
  const apiKey = process.env.EMAIL_API_KEY || '';
  const fromEmail = process.env.EMAIL_FROM || 'noreply@nigine.edu.ng';
  const fromName = process.env.EMAIL_FROM_NAME || 'NIGINE Engineering Hub';

  if (!apiKey) {
    console.warn('[email] EMAIL_API_KEY is not configured. Email simulated successfully in dev logs.');
    console.log(`[Email Simulation] To: ${payload.to} | Subject: ${payload.subject}`);
    return { success: true };
  }

  try {
    if (provider === 'brevo') {
      const res = await fetch('https://api.brevo.com/v3/smtp/email', {
        method: 'POST',
        headers: {
          'accept': 'application/json',
          'api-key': apiKey,
          'content-type': 'application/json',
        },
        body: JSON.stringify({
          sender: { name: fromName, email: fromEmail },
          to: [{ email: payload.to }],
          subject: payload.subject,
          htmlContent: payload.htmlContent,
          textContent: payload.textContent,
        }),
      });
      if (!res.ok) {
        const errBody = await res.text();
        throw new Error(`Brevo API error ${res.status}: ${errBody}`);
      }
      return { success: true };
    } else {
      // Default to Resend
      const res = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${apiKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          from: `${fromName} <${fromEmail}>`,
          to: [payload.to],
          subject: payload.subject,
          html: payload.htmlContent,
          text: payload.textContent,
        }),
      });
      if (!res.ok) {
        const errBody = await res.text();
        throw new Error(`Resend API error ${res.status}: ${errBody}`);
      }
      return { success: true };
    }
  } catch (err: unknown) {
    const msg = (err as Error)?.message || String(err);
    console.error('[email] Failed to send email:', msg);
    return { success: false, error: msg };
  }
}

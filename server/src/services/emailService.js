import { isLocalDatabase } from '../config/supabase.js';

// Transactional email (password reset, email verification).
// - brevo: real email through Brevo's API (free plan: 300 emails a day). Turned on by
//   BREVO_API_KEY and EMAIL_FROM (a sender address verified in Brevo).
// - demo: nothing is sent; the link is printed in the API console. Allowed only
//   in local development, because a reset link shown to anyone would let them
//   take over any account.

export function emailProvider(env = process.env) {
  return env.BREVO_API_KEY && env.EMAIL_FROM ? 'brevo' : 'demo';
}

export function isLocalDevelopment(env = process.env) {
  return env.RENDER !== 'true' && env.NODE_ENV !== 'production' && isLocalDatabase(env.SUPABASE_URL);
}

// Email links are usable only with a real provider, or with demo mode on a laptop.
export function emailAvailable(env = process.env) {
  return emailProvider(env) === 'brevo' || isLocalDevelopment(env);
}

export function appUrl(env = process.env) {
  const configured = env.APP_URL || (env.CORS_ORIGIN || '').split(',')[0].trim();
  return (configured || 'http://localhost:5173').replace(/\/+$/, '');
}

const escapeHtml = (value) => String(value).replace(/[&<>"']/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char]));

// With `code` instead of a link, the email shows a big one-time code (no button).
export function emailLayout({ title, intro, buttonLabel, link, outro, code }) {
  const html = `<!doctype html><html><body style="margin:0;background:#f5f5f2;font-family:-apple-system,Segoe UI,Arial,sans-serif;color:#20221d">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="padding:32px 16px">
<table role="presentation" width="100%" style="max-width:480px;background:#ffffff;border-radius:14px;padding:28px" cellpadding="0" cellspacing="0">
<tr><td style="font-size:22px;font-weight:800;letter-spacing:-0.5px">WeHaul</td></tr>
<tr><td style="padding-top:18px;font-size:20px;font-weight:700">${escapeHtml(title)}</td></tr>
<tr><td style="padding-top:10px;font-size:15px;line-height:1.55;color:#4b4f47">${escapeHtml(intro)}</td></tr>
${code ? `<tr><td style="padding-top:22px"><div style="display:inline-block;background:#f5f5f2;border-radius:12px;padding:14px 22px;font-size:32px;font-weight:800;letter-spacing:8px;font-family:Menlo,Consolas,monospace">${escapeHtml(code)}</div></td></tr>` : `<tr><td style="padding-top:22px"><a href="${escapeHtml(link)}" style="display:inline-block;background:#f5c400;color:#171916;text-decoration:none;font-weight:700;padding:14px 22px;border-radius:10px">${escapeHtml(buttonLabel)}</a></td></tr>`}
<tr><td style="padding-top:22px;font-size:13px;line-height:1.5;color:#7a7f76">${escapeHtml(outro)}${code ? '' : `<br><br>If the button does not work, copy this link:<br><span style="word-break:break-all">${escapeHtml(link)}</span>`}</td></tr>
</table></td></tr></table></body></html>`;
  const text = code ? `${title}\n\n${intro}\n\n${code}\n\n${outro}` : `${title}\n\n${intro}\n\n${buttonLabel}: ${link}\n\n${outro}`;
  return { html, text };
}

export async function sendEmail({ to, subject, html, text }, { fetchImpl = fetch, env = process.env } = {}) {
  if (emailProvider(env) === 'demo') {
    if (!isLocalDevelopment(env)) throw Object.assign(new Error('Email is not set up on this server yet.'), { statusCode: 503, code: 'EMAIL_UNAVAILABLE', expose: true });
    console.log(`\n[demo email] To: ${to}\nSubject: ${subject}\n${text}\n`);
    return { provider: 'demo' };
  }
  const response = await fetchImpl('https://api.brevo.com/v3/smtp/email', {
    method: 'POST',
    headers: { 'api-key': env.BREVO_API_KEY, 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify({ sender: { email: env.EMAIL_FROM, name: env.EMAIL_FROM_NAME || 'WeHaul' }, to: [{ email: to }], subject, htmlContent: html, textContent: text }),
    signal: AbortSignal.timeout(10000),
  });
  if (!response.ok) {
    const body = await response.json().catch(() => ({}));
    console.error(`Brevo email error ${response.status}: ${body.code || ''} ${body.message || ''}`);
    throw Object.assign(new Error('We could not send the email right now. Try again in a few minutes.'), { statusCode: 502, code: 'EMAIL_FAILED', expose: true });
  }
  return { provider: 'brevo' };
}

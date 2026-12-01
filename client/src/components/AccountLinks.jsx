import { useEffect, useState } from 'react';
import WeHaulLogo from './WeHaulLogo.jsx';
import { confirmEmailChange, resendVerificationEmail, resetPassword, verifyEmail } from '../services/api.js';

// Screens for the one-time links we email: /?reset=TOKEN and /?verify=TOKEN.

// Reads the link once and removes it from the address bar, so it is not kept in
// the history or shared by accident.
let pageLink; // read once per page load (React may call initializers twice in development)
export function readAccountLink() {
  if (pageLink !== undefined) return pageLink;
  const params = new URLSearchParams(window.location.search);
  const reset = params.get('reset');
  const verify = params.get('verify');
  const emailChange = params.get('email-change');
  pageLink = reset ? { type: 'reset', token: reset } : verify ? { type: 'verify', token: verify } : emailChange ? { type: 'email-change', token: emailChange } : null;
  if (pageLink) window.history.replaceState(null, '', window.location.pathname);
  return pageLink;
}

function storeSession(result) {
  for (const storage of [localStorage, sessionStorage]) { storage.removeItem('wehaul_token'); storage.removeItem('wehaul_user'); }
  localStorage.setItem('wehaul_token', result.token);
  localStorage.setItem('wehaul_user', JSON.stringify(result.user));
}

function LinkShell({ children }) {
  return <div className="link-screen"><header><WeHaulLogo /></header><main className="link-card">{children}</main></div>;
}

export function ResetPasswordScreen({ token, onSignedIn, onCancel }) {
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [message, setMessage] = useState('');
  const [saving, setSaving] = useState(false);

  async function submit(event) {
    event.preventDefault();
    if (password.length < 8) { setMessage('Use at least 8 characters.'); return; }
    if (password !== confirm) { setMessage('The two passwords do not match.'); return; }
    setSaving(true);
    setMessage('');
    try {
      const result = await resetPassword(token, password);
      storeSession(result);
      onSignedIn(result.user);
    } catch (error) { setMessage(error.message); } finally { setSaving(false); }
  }

  return <LinkShell>
    <h1>Choose a new password</h1>
    <p>Pick a password you don't use anywhere else. You'll be signed in right after.</p>
    <form onSubmit={submit} className="auth-panel">
      <label>New password<input type="password" value={password} onChange={(event) => setPassword(event.target.value)} autoComplete="new-password" minLength={8} maxLength={72} required autoFocus /></label>
      <label>Confirm new password<input type="password" value={confirm} onChange={(event) => setConfirm(event.target.value)} autoComplete="new-password" minLength={8} maxLength={72} required /></label>
      <button className="primary-button" disabled={saving}>{saving ? 'Saving…' : 'Save and sign in'}</button>
      {message && <p className="form-message" role="alert">{message}</p>}
    </form>
    <button type="button" className="forgot-link" onClick={onCancel}>Cancel</button>
  </LinkShell>;
}

export function VerifyEmailScreen({ token, onVerified, onContinue }) {
  const [state, setState] = useState({ status: 'checking', message: '' });

  useEffect(() => {
    let active = true;
    verifyEmail(token)
      .then(({ data }) => { if (active) { setState({ status: 'done', message: '' }); onVerified?.(data); } })
      .catch((error) => { if (active) setState({ status: 'error', message: error.message }); });
    return () => { active = false; };
  }, [token]);

  return <LinkShell>
    {state.status === 'checking' && <><span className="spinner" /><p>Confirming your email…</p></>}
    {state.status === 'done' && <><h1>Email confirmed</h1><p>Thanks! You can now recover your account by email if you ever forget your password.</p></>}
    {state.status === 'error' && <><h1>We couldn't confirm your email</h1><p>{state.message}</p><p className="form-hint">Sign in and use "Resend link" to get a new one.</p></>}
    {state.status !== 'checking' && <button className="primary-button" onClick={onContinue}>Continue to WeHaul</button>}
  </LinkShell>;
}

export function EmailChangeScreen({ token, onDone }) {
  const [state, setState] = useState({ status: 'checking', message: '', result: null });
  useEffect(() => {
    let active = true;
    confirmEmailChange(token)
      .then((result) => { if (active) { storeSession(result); setState({ status: 'done', message: '', result }); } })
      .catch((error) => { if (active) setState({ status: 'error', message: error.message, result: null }); });
    return () => { active = false; };
  }, [token]);
  return <LinkShell>
    {state.status === 'checking' && <><span className="spinner" /><p>Updating your email…</p></>}
    {state.status === 'done' && <><h1>Email updated</h1><p>Your WeHaul account now uses {state.result.user.email}.</p></>}
    {state.status === 'error' && <><h1>We couldn't change your email</h1><p>{state.message}</p></>}
    {state.status !== 'checking' && <button className="primary-button" onClick={() => onDone(state.result)}>Continue to WeHaul</button>}
  </LinkShell>;
}

// Shown in the dashboard until a password account confirms its email.
export function EmailVerifyBanner({ user }) {
  const [hidden, setHidden] = useState(() => sessionStorage.getItem('wehaul_hide_verify') === '1');
  const [state, setState] = useState({ status: 'idle', message: '', devLink: '' });
  if (!user || user.email_verified_at || user.google_linked || hidden || user.email_verified_at === undefined) return null;

  async function resend() {
    setState({ status: 'sending', message: '', devLink: '' });
    try {
      const { data } = await resendVerificationEmail();
      setState({ status: 'sent', message: data.status === 'already_verified' ? 'Your email is already confirmed.' : `We sent a new link to ${user.email}.`, devLink: data.dev_link || '' });
    } catch (error) { setState({ status: 'error', message: error.message, devLink: '' }); }
  }

  return <div className="verify-banner" role="status">
    <div>
      <strong>Confirm your email</strong>
      <p>{state.message || `We sent a link to ${user.email}. It lets you recover your account if you forget your password.`}</p>
      {state.devLink && <a href={state.devLink}>Local development: open the link</a>}
    </div>
    <div className="verify-banner-actions">
      <button type="button" onClick={resend} disabled={state.status === 'sending'}>{state.status === 'sending' ? 'Sending…' : 'Resend link'}</button>
      <button type="button" aria-label="Hide" onClick={() => { sessionStorage.setItem('wehaul_hide_verify', '1'); setHidden(true); }}>×</button>
    </div>
  </div>;
}

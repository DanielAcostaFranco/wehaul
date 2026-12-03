import { useState } from 'react';
import { googleSignIn, loginUser, registerUser, requestPasswordReset } from '../services/api.js';
import GoogleSignIn from './GoogleSignIn.jsx';

// Shared demo logins are handy in development but must not be advertised on the
// public site (anyone could act as the demo driver). Set VITE_SHOW_DEMO_ACCOUNTS=true to show them.
const SHOW_DEMO_ACCOUNTS = import.meta.env.DEV || import.meta.env.VITE_SHOW_DEMO_ACCOUNTS === 'true';

export default function AuthPanel({ onAuthenticated, initialMode = 'login', initialRole = 'customer' }) {
  const [mode, setMode] = useState(initialMode);
  const [form, setForm] = useState({ full_name: '', email: localStorage.getItem('wehaul_remembered_email') || '', phone: '', password: '', role: initialRole });
  const [rememberMe, setRememberMe] = useState(Boolean(localStorage.getItem('wehaul_remembered_email')));
  const [step, setStep] = useState(1);
  const [message, setMessage] = useState('');
  const [saving, setSaving] = useState(false);
  const [googlePending, setGooglePending] = useState(null); // { credential, profile } while a new Google user picks a role

  function update(event) { setForm((current) => ({ ...current, [event.target.name]: event.target.value })); }

  async function submit(event) {
    event.preventDefault();
    if (mode === 'register' && step === 1) {
      const identifier = form.identifier?.trim() || '';
      if (!identifier) { setMessage('Enter your phone number or email.'); return; }
      setForm({ ...form, email: identifier.includes('@') ? identifier : '', phone: identifier.includes('@') ? '' : identifier });
      setStep(2);
      setMessage('');
      return;
    }
    setSaving(true);
    setMessage('');
    try {
      const result = mode === 'login' ? await loginUser({ email: form.email, password: form.password }) : await registerUser(form);
      saveSession(result, mode === 'register' || rememberMe);
      if (mode === 'login' && rememberMe) localStorage.setItem('wehaul_remembered_email', form.email.trim());
      else if (mode === 'login') localStorage.removeItem('wehaul_remembered_email');
      onAuthenticated(result.user);
    } catch (error) { setMessage(error.message); }
    finally { setSaving(false); }
  }

  function saveSession(result, remember) {
    localStorage.removeItem('wehaul_token');
    localStorage.removeItem('wehaul_user');
    sessionStorage.removeItem('wehaul_token');
    sessionStorage.removeItem('wehaul_user');
    const storage = remember ? localStorage : sessionStorage;
    storage.setItem('wehaul_token', result.token);
    storage.setItem('wehaul_user', JSON.stringify(result.user));
  }

  async function continueWithGoogle(credential, role) {
    setSaving(true);
    setMessage('');
    try {
      const result = await googleSignIn(credential, role);
      if (result.needs_role) { setGooglePending({ credential, profile: result.profile }); return; }
      saveSession(result, true);
      onAuthenticated(result.user);
    } catch (error) {
      setGooglePending(null);
      setMessage(error.message);
    } finally { setSaving(false); }
  }

  if (googlePending) {
    return <section className="auth-panel google-role-step">
      <p className="identifier-note">Signed in with Google as <strong>{googlePending.profile.email}</strong></p>
      <h3>How will you use WeHaul?</h3>
      <div className="role-choices">
        <button type="button" disabled={saving} onClick={() => continueWithGoogle(googlePending.credential, 'customer')}><strong>I need to move something</strong><span>Customer account</span></button>
        <button type="button" disabled={saving} onClick={() => continueWithGoogle(googlePending.credential, 'driver')}><strong>I want to drive and earn</strong><span>Driver account</span></button>
      </div>
      {saving && <p className="form-hint">Creating your account…</p>}
      {message && <p className="form-message">{message}</p>}
      <button type="button" className="text-button" onClick={() => { setGooglePending(null); setMessage(''); }}>Use a different account</button>
    </section>;
  }

  if (mode === 'forgot') return <ForgotPassword initialEmail={form.email} onBack={() => { setMode('login'); setMessage(''); }} />;

  return (
    <section className="auth-panel">
      <div className="auth-tabs"><button className={mode === 'login' ? 'active' : ''} onClick={() => { setMode('login'); setStep(1); setMessage(''); }}>Log in</button><button className={mode === 'register' ? 'active' : ''} onClick={() => { setMode('register'); setStep(1); setMessage(''); }}>Create account</button></div>
      {!(mode === 'register' && step === 2) && <GoogleSignIn text={mode === 'register' ? 'signup_with' : 'continue_with'} onCredential={(credential) => continueWithGoogle(credential)} disabled={saving} />}
      <form onSubmit={submit}>
        {mode === 'register' && step === 1 && <label>Phone number or email<input name="identifier" type="text" value={form.identifier || ''} onChange={update} placeholder="you@example.com or (208) 555-0100" autoFocus required /></label>}
        {mode === 'register' && step === 1 && <button className="primary-button">Continue</button>}
        {mode === 'register' && step === 2 && <>
          <p className="identifier-note">Contact: <strong>{form.email || form.phone}</strong></p>
          <label>Full name<input name="full_name" value={form.full_name} onChange={update} required /></label>
          {!form.email && <label>Email<input name="email" type="email" value={form.email} onChange={update} required /></label>}
          <label>Password<input name="password" type="password" value={form.password} onChange={update} minLength="8" required /></label>
          <label>Account type<select name="role" value={form.role} onChange={update}><option value="customer">Customer</option><option value="driver">Driver</option></select></label>
          <button className="primary-button" disabled={saving}>{saving ? 'Please wait...' : 'Create account'}</button>
        </>}
        {mode === 'login' && <><label>Email<input name="email" type="email" value={form.email} onChange={update} autoComplete="username" required /></label><label>Password<input name="password" type="password" value={form.password} onChange={update} minLength="8" autoComplete="current-password" required /></label><button type="button" className="forgot-link" onClick={() => { setMode('forgot'); setMessage(''); }}>Forgot password?</button><label className="remember-me"><input type="checkbox" checked={rememberMe} onChange={(event) => setRememberMe(event.target.checked)} /><span>Remember me</span></label><button className="primary-button" disabled={saving}>{saving ? 'Please wait...' : 'Log in'}</button>{SHOW_DEMO_ACCOUNTS && <div className="demo-login-note"><strong>Demo accounts</strong><span>Customer: customer@wehaul.demo</span><span>Driver: driver1@wehaul.demo</span><span>Password: Demo1234!</span></div>}</>}
        {message && <p className="form-message">{message}</p>}
      </form>
    </section>
  );
}

function ForgotPassword({ initialEmail, onBack }) {
  const [email, setEmail] = useState(initialEmail || '');
  const [state, setState] = useState({ status: 'idle', message: '', devLink: '' });

  async function submit(event) {
    event.preventDefault();
    setState({ status: 'sending', message: '', devLink: '' });
    try {
      const result = await requestPasswordReset(email.trim());
      setState({ status: 'sent', message: result.message, devLink: result.dev_link || '' });
    } catch (error) { setState({ status: 'error', message: error.message, devLink: '' }); }
  }

  return <section className="auth-panel forgot-panel">
    <h3>Reset your password</h3>
    {state.status === 'sent'
      ? <><p className="forgot-sent">{state.message}</p>{state.devLink && <p className="form-hint">Local development: <a href={state.devLink}>open the reset link</a> (also printed in the API console).</p>}</>
      : <form onSubmit={submit}>
        <p className="form-hint">Enter the email you use for WeHaul and we'll send you a link to choose a new password.</p>
        <label>Email<input type="email" value={email} onChange={(event) => setEmail(event.target.value)} autoComplete="username" required autoFocus /></label>
        <button className="primary-button" disabled={state.status === 'sending'}>{state.status === 'sending' ? 'Sending…' : 'Send reset link'}</button>
        {state.status === 'error' && <p className="form-message">{state.message}</p>}
      </form>}
    <button type="button" className="forgot-link" onClick={onBack}>Back to log in</button>
  </section>;
}

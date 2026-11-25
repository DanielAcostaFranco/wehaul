import { useState } from 'react';
import { loginUser, registerUser } from '../services/api.js';

export default function AuthPanel({ onAuthenticated, initialMode = 'login' }) {
  const [mode, setMode] = useState(initialMode);
  const [form, setForm] = useState({ full_name: '', email: localStorage.getItem('wehaul_remembered_email') || '', phone: '', password: '', role: 'customer' });
  const [rememberMe, setRememberMe] = useState(Boolean(localStorage.getItem('wehaul_remembered_email')));
  const [step, setStep] = useState(1);
  const [message, setMessage] = useState('');
  const [saving, setSaving] = useState(false);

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
      localStorage.removeItem('wehaul_token');
      localStorage.removeItem('wehaul_user');
      sessionStorage.removeItem('wehaul_token');
      sessionStorage.removeItem('wehaul_user');
      const shouldRemember = mode === 'register' || rememberMe;
      const storage = shouldRemember ? localStorage : sessionStorage;
      storage.setItem('wehaul_token', result.token);
      storage.setItem('wehaul_user', JSON.stringify(result.user));
      if (mode === 'login' && rememberMe) localStorage.setItem('wehaul_remembered_email', form.email.trim());
      else if (mode === 'login') localStorage.removeItem('wehaul_remembered_email');
      onAuthenticated(result.user);
    } catch (error) { setMessage(error.message); }
    finally { setSaving(false); }
  }

  return (
    <section className="auth-panel">
      <div className="auth-tabs"><button className={mode === 'login' ? 'active' : ''} onClick={() => { setMode('login'); setStep(1); setMessage(''); }}>Log in</button><button className={mode === 'register' ? 'active' : ''} onClick={() => { setMode('register'); setStep(1); setMessage(''); }}>Create account</button></div>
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
        {mode === 'login' && <><label>Email<input name="email" type="email" value={form.email} onChange={update} autoComplete="username" required /></label><label>Password<input name="password" type="password" value={form.password} onChange={update} minLength="8" autoComplete="current-password" required /></label><label className="remember-me"><input type="checkbox" checked={rememberMe} onChange={(event) => setRememberMe(event.target.checked)} /><span>Remember me</span></label><button className="primary-button" disabled={saving}>{saving ? 'Please wait...' : 'Log in'}</button><div className="demo-login-note"><strong>Demo accounts</strong><span>Customer: customer@wehaul.demo</span><span>Driver: driver1@wehaul.demo</span><span>Password: Demo1234!</span></div></>}
        <button type="button" className="google-button" disabled aria-label="Google sign-in coming soon"><svg className="google-logo" viewBox="0 0 24 24" aria-hidden="true"><path fill="#4285F4" d="M21.35 12.23c0-.73-.07-1.43-.2-2.1H12v3.98h5.24a4.48 4.48 0 0 1-1.94 2.94v2.45h3.14c1.84-1.69 2.91-4.18 2.91-7.27Z"/><path fill="#34A853" d="M12 21.67c2.63 0 4.84-.87 6.45-2.36l-3.14-2.45c-.87.58-1.98.92-3.31.92-2.54 0-4.7-1.72-5.47-4.03H3.28v2.53A9.74 9.74 0 0 0 12 21.67Z"/><path fill="#FBBC05" d="M6.53 13.75a5.86 5.86 0 0 1 0-3.5V7.72H3.28a9.74 9.74 0 0 0 0 8.56l3.25-2.53Z"/><path fill="#EA4335" d="M12 6.22c1.43 0 2.71.49 3.72 1.46l2.79-2.79C16.84 3.3 14.63 2.33 12 2.33a9.74 9.74 0 0 0-8.72 5.39l3.25 2.53C7.3 7.94 9.46 6.22 12 6.22Z"/></svg>Google sign-in coming soon</button>
        {message && <p className="form-message">{message}</p>}
      </form>
    </section>
  );
}

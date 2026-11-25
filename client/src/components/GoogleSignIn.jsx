import { useEffect, useRef, useState } from 'react';
import { getAuthConfig } from '../services/api.js';

// Google Identity Services: Google draws its own official button and hands us a
// signed ID token (the "credential"). The API verifies it with Google.
const SCRIPT_URL = 'https://accounts.google.com/gsi/client';
let scriptPromise = null;
let configPromise = null;

function loadScript() {
  if (window.google?.accounts?.id) return Promise.resolve();
  scriptPromise ||= new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.src = SCRIPT_URL;
    script.async = true;
    script.onload = resolve;
    script.onerror = () => { scriptPromise = null; reject(new Error('Google sign-in could not load.')); };
    document.head.appendChild(script);
  });
  return scriptPromise;
}

// The free API host can be waking up when the page loads, so retry a few times
// before deciding Google sign-in is unavailable.
async function fetchClientId() {
  for (let attempt = 0; attempt < 5; attempt += 1) {
    try { return (await getAuthConfig()).google_client_id || null; }
    catch { await new Promise((resolve) => setTimeout(resolve, 2000 * (attempt + 1))); }
  }
  throw new Error('Auth settings unavailable');
}

function loadClientId() {
  configPromise ||= fetchClientId().catch(() => { configPromise = null; return null; });
  return configPromise;
}

export default function GoogleSignIn({ onCredential, text = 'continue_with', disabled = false }) {
  const holder = useRef(null);
  const callback = useRef(onCredential);
  callback.current = onCredential;
  const [state, setState] = useState('loading'); // loading | ready | unavailable

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const clientId = await loadClientId();
      if (!clientId) { if (!cancelled) setState('unavailable'); return; }
      try { await loadScript(); } catch { if (!cancelled) setState('unavailable'); return; }
      if (cancelled || !holder.current) return;
      window.google.accounts.id.initialize({
        client_id: clientId,
        callback: ({ credential }) => callback.current?.(credential),
        ux_mode: 'popup',
        auto_select: false,
        cancel_on_tap_outside: true,
        itp_support: true,
      });
      const width = Math.min(400, Math.max(200, Math.floor(holder.current.getBoundingClientRect().width)));
      holder.current.innerHTML = '';
      window.google.accounts.id.renderButton(holder.current, { type: 'standard', theme: 'outline', size: 'large', shape: 'rectangular', text, logo_alignment: 'center', width, locale: 'en' });
      setState('ready');
    })();
    return () => { cancelled = true; };
  }, [text]);

  if (state === 'unavailable') return null;
  return <div className={`google-signin ${disabled ? 'is-disabled' : ''}`} aria-busy={state === 'loading'}>
    <div ref={holder} className="google-signin-button" />
    <div className="or-divider"><span>or use your email</span></div>
  </div>;
}

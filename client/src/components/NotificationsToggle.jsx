import { useEffect, useState } from 'react';
import { disablePush, enablePush, pushState } from '../services/push.js';

const COPY = {
  'needs-install': 'On iPhone, add WeHaul to your Home Screen first: tap Share, then "Add to Home Screen", and open it from there.',
  unsupported: "This browser can't show notifications.",
  'off-server': 'Notifications are not set up yet.',
  denied: 'Notifications are blocked for WeHaul. Allow them in your browser or phone settings, then come back.',
  on: 'Notifications are on for this device.',
  off: 'Notifications are off on this device.',
};

export function NotificationsToggle({ compact = false }) {
  const [state, setState] = useState('loading');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => { pushState().then(setState).catch(() => setState('unsupported')); }, []);
  if (state === 'loading' || (compact && ['on', 'unsupported', 'off-server'].includes(state))) return null;
  async function toggle() {
    setBusy(true);
    setError('');
    try { setState(state === 'on' ? await disablePush() : await enablePush()); } catch (err) { setError(err.message); setState(await pushState().catch(() => state)); } finally { setBusy(false); }
  }
  const canToggle = state === 'on' || state === 'off';
  return <div className={`notify-toggle ${compact ? 'is-compact' : ''}`}>
    <p>{compact && state === 'off' ? 'Turn on notifications so you hear about new jobs even with WeHaul closed.' : COPY[state]}</p>
    {canToggle && <button type="button" className={state === 'on' ? 'secondary-button' : 'primary-button'} onClick={toggle} disabled={busy}>{busy ? 'One moment…' : state === 'on' ? 'Turn off' : 'Turn on notifications'}</button>}
    {error && <p className="form-message" role="alert">{error}</p>}
  </div>;
}

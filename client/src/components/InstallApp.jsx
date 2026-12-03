import { useEffect, useState } from 'react';
import { isInstalledApp, isIos } from '../services/push.js';

// Chrome/Android offers an install prompt; we keep it so a button can show it later.
let deferredPrompt = null;
if (typeof window !== 'undefined') {
  window.addEventListener('beforeinstallprompt', (event) => { event.preventDefault(); deferredPrompt = event; });
}

// "Add WeHaul to your Home Screen" so it opens full screen, like an app.
export default function InstallApp() {
  const [installed, setInstalled] = useState(isInstalledApp);
  const [canPrompt, setCanPrompt] = useState(Boolean(deferredPrompt));
  useEffect(() => {
    const ready = (event) => { event.preventDefault(); deferredPrompt = event; setCanPrompt(true); };
    const done = () => { deferredPrompt = null; setInstalled(true); };
    window.addEventListener('beforeinstallprompt', ready);
    window.addEventListener('appinstalled', done);
    return () => { window.removeEventListener('beforeinstallprompt', ready); window.removeEventListener('appinstalled', done); };
  }, []);

  if (installed || (!canPrompt && !isIos())) return null;

  async function install() {
    if (!deferredPrompt) return;
    deferredPrompt.prompt();
    const { outcome } = await deferredPrompt.userChoice.catch(() => ({ outcome: 'dismissed' }));
    deferredPrompt = null;
    setCanPrompt(false);
    if (outcome === 'accepted') setInstalled(true);
  }

  return <section className="account-section install-app">
    <img src="/icons/icon-192.png" alt="" width="52" height="52" />
    <div>
      <h2>Get the WeHaul app</h2>
      {canPrompt
        ? <p className="account-description">Add WeHaul to your Home Screen. It opens full screen and can notify you about your trips.</p>
        : <p className="account-description">In Safari, tap <strong>Share</strong> <span aria-hidden="true">⬆︎</span>, then <strong>Add to Home Screen</strong>. WeHaul then opens full screen and can send you notifications.</p>}
      {canPrompt && <button className="primary-button" onClick={install}>Install WeHaul</button>}
    </div>
  </section>;
}

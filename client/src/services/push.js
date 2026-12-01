import { getPushConfig, subscribePush, unsubscribePush } from './api.js';

// Web push: notifications on the phone/computer when WeHaul is not open.
// iPhone needs WeHaul added to the Home Screen (Share → Add to Home Screen).

export function pushSupported() {
  return typeof window !== 'undefined' && 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
}

export function isIos() {
  return /iphone|ipad|ipod/i.test(navigator.userAgent);
}

export function isInstalledApp() {
  return window.matchMedia?.('(display-mode: standalone)').matches || window.navigator.standalone === true;
}

export async function registerServiceWorker() {
  if (!('serviceWorker' in navigator)) return null;
  try { return await navigator.serviceWorker.register('/sw.js'); } catch { return null; }
}

function keyToBytes(base64) {
  const padded = (base64 + '='.repeat((4 - (base64.length % 4)) % 4)).replace(/-/g, '+').replace(/_/g, '/');
  return Uint8Array.from(atob(padded), (char) => char.charCodeAt(0));
}

// 'unsupported' | 'needs-install' | 'off-server' | 'denied' | 'on' | 'off'
export async function pushState() {
  if (!pushSupported()) return isIos() && !isInstalledApp() ? 'needs-install' : 'unsupported';
  const { data } = await getPushConfig().catch(() => ({ data: { enabled: false } }));
  if (!data?.enabled) return 'off-server';
  if (Notification.permission === 'denied') return 'denied';
  const registration = await navigator.serviceWorker.getRegistration();
  const subscription = await registration?.pushManager.getSubscription();
  return subscription ? 'on' : 'off';
}

export async function enablePush() {
  const { data } = await getPushConfig();
  if (!data?.enabled) throw new Error('Notifications are not set up on the server yet.');
  const permission = await Notification.requestPermission();
  if (permission !== 'granted') throw new Error('Notifications are blocked. Allow them in your browser settings.');
  const registration = (await registerServiceWorker()) || (await navigator.serviceWorker.ready);
  const subscription = await registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyToBytes(data.public_key) });
  await subscribePush(subscription.toJSON());
  return 'on';
}

export async function disablePush() {
  const registration = await navigator.serviceWorker.getRegistration();
  const subscription = await registration?.pushManager.getSubscription();
  if (subscription) {
    await unsubscribePush(subscription.endpoint).catch(() => {});
    await subscription.unsubscribe();
  }
  return 'off';
}

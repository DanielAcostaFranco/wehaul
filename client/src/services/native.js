import { useEffect, useRef, useState } from 'react';

// Small helpers that make WeHaul behave like an installed phone app.

const coarse = () => typeof window !== 'undefined' && window.matchMedia?.('(pointer: coarse)').matches;

// A short buzz on Android (iPhone browsers ignore vibration).
export function haptic(pattern = 8) {
  // Browsers block vibration until the person has tapped the page at least once.
  try { if (coarse() && navigator.vibrate && navigator.userActivation?.hasBeenActive !== false) navigator.vibrate(pattern); } catch { /* not supported */ }
}

export function useOnlineStatus() {
  const [online, setOnline] = useState(() => (typeof navigator === 'undefined' ? true : navigator.onLine !== false));
  useEffect(() => {
    const on = () => setOnline(true);
    const off = () => setOnline(false);
    window.addEventListener('online', on);
    window.addEventListener('offline', off);
    return () => { window.removeEventListener('online', on); window.removeEventListener('offline', off); };
  }, []);
  return online;
}

// Pull down at the top of the page to refresh, like a native list.
// Returns how far the user has pulled (0..1) and whether it is refreshing.
export function usePullToRefresh(onRefresh, { enabled = true, threshold = 72 } = {}) {
  const [pull, setPull] = useState(0);
  const [refreshing, setRefreshing] = useState(false);
  const callback = useRef(onRefresh);
  callback.current = onRefresh;

  useEffect(() => {
    if (!enabled || !coarse()) return undefined;
    let startY = null;
    let distance = 0;
    let busy = false;
    function start(event) {
      if (busy || window.scrollY > 0 || event.touches.length !== 1) { startY = null; return; }
      if (event.target.closest?.('.trip-modal, .sheet, .leaflet-container, input, textarea, select')) { startY = null; return; }
      startY = event.touches[0].clientY;
      distance = 0;
    }
    function move(event) {
      if (startY == null) return;
      const delta = event.touches[0].clientY - startY;
      if (delta <= 0 || window.scrollY > 0) { if (distance) setPull(0); distance = 0; return; }
      distance = Math.min(delta * 0.5, threshold * 1.5);
      setPull(distance / threshold);
    }
    async function end() {
      if (startY == null) return;
      startY = null;
      if (distance < threshold) { setPull(0); distance = 0; return; }
      busy = true;
      haptic(12);
      setRefreshing(true);
      setPull(1);
      try { await callback.current?.(); } catch { /* the page shows its own error */ }
      busy = false;
      distance = 0;
      setRefreshing(false);
      setPull(0);
    }
    window.addEventListener('touchstart', start, { passive: true });
    window.addEventListener('touchmove', move, { passive: true });
    window.addEventListener('touchend', end);
    window.addEventListener('touchcancel', end);
    return () => {
      window.removeEventListener('touchstart', start);
      window.removeEventListener('touchmove', move);
      window.removeEventListener('touchend', end);
      window.removeEventListener('touchcancel', end);
    };
  }, [enabled, threshold]);

  return { pull, refreshing };
}

// Keep the page behind a sheet or dialog from scrolling (iOS needs position: fixed).
let locks = 0;
let savedScroll = 0;
export function lockScroll() {
  if (locks++ > 0) return;
  savedScroll = window.scrollY;
  const body = document.body.style;
  body.position = 'fixed';
  body.top = `-${savedScroll}px`;
  body.left = '0';
  body.right = '0';
  body.overflow = 'hidden';
}
export function unlockScroll() {
  if (locks === 0 || --locks > 0) return;
  const body = document.body.style;
  body.position = '';
  body.top = '';
  body.left = '';
  body.right = '';
  body.overflow = '';
  window.scrollTo(0, savedScroll);
}

// Lets the phone's back button / back swipe close an overlay instead of leaving the page.
// When an overlay closes itself we step history back once; that step must not close
// the next overlay, so it is marked and skipped.
let ownBacks = 0;
let skipThisPop = false;
if (typeof window !== 'undefined') {
  window.addEventListener('popstate', () => {
    skipThisPop = ownBacks > 0;
    if (skipThisPop) ownBacks -= 1;
  });
}

export function useBackToClose(open, onClose, key) {
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  useEffect(() => {
    if (!open) return undefined;
    const marker = `wehaul-${key}-${Date.now()}-${Math.random()}`;
    let pushed = false;
    let closedByBack = false;
    function onPop() {
      if (skipThisPop || window.history.state?.overlay === marker) return;
      closedByBack = true;
      closeRef.current?.();
    }
    // Deferred so a mount that is immediately undone (React dev mode) leaves history alone.
    const timer = window.setTimeout(() => {
      window.history.pushState({ ...(window.history.state || {}), overlay: marker }, '');
      pushed = true;
      window.addEventListener('popstate', onPop);
    }, 0);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('popstate', onPop);
      if (pushed && !closedByBack && window.history.state?.overlay === marker) {
        ownBacks += 1;
        window.history.back();
      }
    };
  }, [open, key]);
}

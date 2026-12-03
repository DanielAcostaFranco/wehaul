import { useEffect, useRef, useState } from 'react';
import { lockScroll, unlockScroll, useBackToClose } from '../services/native.js';

// A bottom sheet on phones (centered dialog on bigger screens). Slides up,
// can be dragged down to close, and the phone's back button closes it.
export default function Sheet({ open, onClose, labelledBy, className = '', children, historyKey = 'sheet' }) {
  const panel = useRef(null);
  const drag = useRef(null);
  const [offset, setOffset] = useState(0);
  const [closing, setClosing] = useState(false);

  useBackToClose(open, onClose, historyKey);

  useEffect(() => {
    if (!open) return undefined;
    lockScroll();
    setOffset(0);
    setClosing(false);
    const onKey = (event) => { if (event.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => { window.removeEventListener('keydown', onKey); unlockScroll(); };
  }, [open, onClose]);

  if (!open) return null;

  function dismiss() {
    setClosing(true);
    window.setTimeout(onClose, 180);
  }

  // Drag down from the handle, or from anywhere when the sheet is scrolled to the top.
  function touchStart(event) {
    const fromHandle = event.target.closest('.sheet-handle-area');
    if (!fromHandle && panel.current.scrollTop > 0) { drag.current = null; return; }
    if (event.target.closest('.leaflet-container, input, textarea, select')) { drag.current = null; return; }
    drag.current = { y: event.touches[0].clientY, t: Date.now(), active: false };
  }
  function touchMove(event) {
    if (!drag.current) return;
    const delta = event.touches[0].clientY - drag.current.y;
    if (delta <= 0) { if (drag.current.active) setOffset(0); return; }
    if (!drag.current.active && delta < 8) return;
    drag.current.active = true;
    setOffset(delta);
  }
  function touchEnd(event) {
    const current = drag.current;
    drag.current = null;
    if (!current?.active) return;
    const delta = event.changedTouches[0].clientY - current.y;
    const speed = delta / Math.max(1, Date.now() - current.t);
    if (delta > 120 || speed > 0.6) dismiss();
    else setOffset(0);
  }

  return <div className={`sheet-backdrop sheet-backdrop-${historyKey} ${closing ? 'is-closing' : ''}`} role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) dismiss(); }}>
    <section
      ref={panel}
      className={`sheet ${className} ${offset ? 'is-dragging' : ''}`}
      style={offset ? { transform: `translateY(${offset}px)` } : undefined}
      role="dialog"
      aria-modal="true"
      aria-labelledby={labelledBy}
      onTouchStart={touchStart}
      onTouchMove={touchMove}
      onTouchEnd={touchEnd}
      onTouchCancel={() => { drag.current = null; setOffset(0); }}
    >
      <div className="sheet-handle-area" aria-hidden="true"><span className="sheet-handle" /></div>
      {children}
    </section>
  </div>;
}

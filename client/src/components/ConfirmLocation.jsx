import { Suspense, lazy, useEffect, useRef, useState } from 'react';
import { geoReverse } from '../services/api.js';
import Sheet from './Sheet.jsx';

const PinPickerMap = lazy(() => import('./PinPickerMap.jsx'));

const COPY = {
  pickup: { eyebrow: 'STEP 1 OF 2', title: 'Confirm your pickup spot', hint: 'Move the map so the pin is exactly where the driver should park.', button: 'Confirm pickup' },
  dropoff: { eyebrow: 'STEP 2 OF 2', title: 'Confirm your drop-off spot', hint: 'Move the map so the pin is exactly where your items go.', button: 'Confirm drop-off' },
};

// Full-screen step after the addresses are found: one map per stop with a
// fixed pin, the address under it, and a confirm button.
export default function ConfirmLocation({ step, points, onConfirm, onBack, onClose }) {
  const start = points[step];
  const [center, setCenter] = useState(start);
  const [label, setLabel] = useState(start?.label || '');
  const [moving, setMoving] = useState(false);
  const [looking, setLooking] = useState(false);
  const lookup = useRef(0);

  // A new step starts from that stop's current point.
  useEffect(() => { if (start) { setCenter(start); setLabel(start.label || ''); } }, [step]);

  async function handleMove(next) {
    setMoving(false);
    setCenter((current) => ({ ...next, label: current?.label }));
    const id = ++lookup.current;
    setLooking(true);
    try {
      const result = await geoReverse(next.lat, next.lng);
      if (id === lookup.current) setLabel(result?.display_name || `${next.lat.toFixed(5)}, ${next.lng.toFixed(5)}`);
    } catch {
      if (id === lookup.current) setLabel(`${next.lat.toFixed(5)}, ${next.lng.toFixed(5)}`);
    } finally {
      if (id === lookup.current) setLooking(false);
    }
  }

  if (!step || !start) return null;
  const copy = COPY[step];
  return <Sheet open onClose={onClose} labelledBy="confirm-location-title" className="confirm-location-sheet" historyKey="confirm-location">
    <div className="confirm-location">
      <span className="eyebrow">{copy.eyebrow}</span>
      <h2 id="confirm-location-title">{copy.title}</h2>
      <p className="confirm-location-hint">{copy.hint}</p>
      <Suspense fallback={<div className="pin-picker"><div className="pin-picker-map skeleton" /></div>}>
        <PinPickerMap key={step} point={{ ...start, key: `${step}-${start.lat}-${start.lng}` }} kind={step} moving={moving} onMoveStart={() => setMoving(true)} onMove={handleMove} />
      </Suspense>
      <div className="confirm-location-address">
        <i className={step === 'pickup' ? 'pickup-dot' : 'dropoff-dot'} />
        <span><small>{step === 'pickup' ? 'Pickup' : 'Drop-off'}</small><strong>{moving || looking ? 'Finding the address…' : label}</strong></span>
      </div>
      <div className="confirm-location-actions">
        <button type="button" className="primary-button" disabled={moving || looking} onClick={() => onConfirm(step, { lat: center.lat, lng: center.lng, label })}>{copy.button}</button>
        {step === 'dropoff' && <button type="button" className="secondary-button" onClick={onBack}>Back to pickup</button>}
      </div>
    </div>
  </Sheet>;
}

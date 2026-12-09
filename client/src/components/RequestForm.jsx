import { useEffect, useRef, useState } from 'react';
import { createTrip, geoReverse, geoSearch, getCards, quoteTrip, uploadTripPhoto } from '../services/api.js';
import { shrinkPhoto } from '../services/images.js';
import { PhoneVerify, formatPhone } from './DriverOnboarding.jsx';
import { PAYMENT_LABELS, distanceMiles, money } from '../services/tripLive.js';
import AddressMap from './LazyMap.jsx';
import Icon from './Icon.jsx';
import Sheet from './Sheet.jsx';
import ConfirmLocation from './ConfirmLocation.jsx';
import { AddCardForm, BrandMark } from './PaymentCards.jsx';

const SAME_PLACE_MILES = 0.05;
const MAX_PHOTOS = 5;
const NO_EXTRAS = { pickup_stairs: 0, pickup_elevator: false, dropoff_stairs: 0, dropoff_elevator: false, needs_help: false };

async function geocode(address) {
  const [result] = await geoSearch(address, { limit: 1 });
  if (!result) throw new Error(`We could not find "${address}". Pick a suggestion or drop a pin on the map.`);
  return { lat: Number(result.lat), lng: Number(result.lon), label: result.display_name };
}

async function reverseGeocode({ lat, lng }) {
  try {
    const result = await geoReverse(lat, lng);
    return result?.display_name || `${lat.toFixed(6)}, ${lng.toFixed(6)}`;
  } catch {
    return `${lat.toFixed(6)}, ${lng.toFixed(6)}`;
  }
}

export default function RequestForm({ initialValues, onPrefillConsumed, onRequested, user, onUserUpdated }) {
  const [form, setForm] = useState(() => ({ pickup_address: initialValues?.pickup_address || '', dropoff_address: initialValues?.dropoff_address || '' }));
  const [vehicleType, setVehicleType] = useState('standard_pickup');
  // 'card:<id>' for a saved card, or 'demo_card' / 'cash_demo'.
  const [paymentMethod, setPaymentMethod] = useState('demo_card');
  const [cards, setCards] = useState([]);
  const [addingCard, setAddingCard] = useState(false);
  const [confirmStep, setConfirmStep] = useState(null); // 'pickup' | 'dropoff' | null
  const [points, setPoints] = useState(() => ({ pickup: initialValues?.pickup_point || null, dropoff: initialValues?.dropoff_point || null }));
  const [quote, setQuote] = useState(null);
  const [quoting, setQuoting] = useState(false);
  const [message, setMessage] = useState('');
  const [saving, setSaving] = useState(false);
  const [locating, setLocating] = useState(false);
  const [mapPointMode, setMapPointMode] = useState('pickup');
  const [suggestions, setSuggestions] = useState({ pickup_address: [], dropoff_address: [] });
  const [activeSuggestionField, setActiveSuggestionField] = useState('');
  const [itemsDescription, setItemsDescription] = useState('');
  const [driverNotes, setDriverNotes] = useState('');
  const [extras, setExtras] = useState(NO_EXTRAS);
  const [photos, setPhotos] = useState([]); // { id, preview, path?, uploading, error? }
  const photoInput = useRef(null);
  const [phone, setPhone] = useState(() => formatPhone(user?.phone || ''));
  const phoneVerified = Boolean(user?.phone_verified_at && user?.phone);
  const quoteRequest = useRef(0);
  const prefillStarted = useRef(false);

  const samePlace = points.pickup && points.dropoff && distanceMiles(points.pickup, points.dropoff) < SAME_PLACE_MILES;

  // Saved demo cards; the default one is picked first.
  useEffect(() => {
    getCards().then((result) => {
      const usable = result.data.filter((card) => !card.expired);
      setCards(usable);
      const preferred = usable.find((card) => card.is_default) || usable[0];
      if (preferred) setPaymentMethod((current) => current === 'demo_card' ? `card:${preferred.id}` : current);
    }).catch(() => {});
  }, []);

  // Prefill from the public landing page.
  useEffect(() => {
    if (!initialValues || prefillStarted.current) return;
    prefillStarted.current = true;
    if (initialValues.pickup_address?.trim() && initialValues.dropoff_address?.trim()) {
      locateBothAddresses().then(() => setConfirmStep('pickup')).catch((error) => setMessage(error.message)).finally(() => onPrefillConsumed?.());
    } else {
      onPrefillConsumed?.();
    }
  }, []);

  // Ask the server for a price whenever both points are set. Only the latest answer is used.
  useEffect(() => {
    if (!points.pickup || !points.dropoff) { setQuote(null); return undefined; }
    if (samePlace) { setQuote(null); setMessage('Pickup and drop-off are the same place. Move one of the pins.'); return undefined; }
    const requestId = ++quoteRequest.current;
    setQuoting(true);
    const timer = window.setTimeout(async () => {
      try {
        const result = await quoteTrip(points.pickup, points.dropoff, extras);
        if (requestId !== quoteRequest.current) return;
        setQuote(result.data);
        setMessage(result.data.route_source === 'estimate' ? 'The map route service is busy, so this price uses an estimated road distance.' : '');
      } catch (error) {
        if (requestId !== quoteRequest.current) return;
        setQuote(null);
        setMessage(error.message);
      } finally {
        if (requestId === quoteRequest.current) setQuoting(false);
      }
    }, 250);
    return () => window.clearTimeout(timer);
  }, [points.pickup, points.dropoff, samePlace, extras]);

  // Address suggestions while typing.
  useEffect(() => {
    const field = activeSuggestionField;
    const value = form[field];
    if (!field || !value || value.trim().length < 3) {
      if (field) setSuggestions((current) => ({ ...current, [field]: [] }));
      return undefined;
    }
    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      try {
        const results = await geoSearch(value, { limit: 5, autocomplete: true, signal: controller.signal });
        setSuggestions((current) => ({ ...current, [field]: results }));
      } catch (error) {
        if (error.name !== 'AbortError') setSuggestions((current) => ({ ...current, [field]: [] }));
      }
    }, 350);
    return () => { window.clearTimeout(timer); controller.abort(); };
  }, [activeSuggestionField, form.pickup_address, form.dropoff_address]);

  function updateAddress(event) {
    const field = event.target.name;
    setForm((current) => ({ ...current, [field]: event.target.value }));
    setPoints((current) => ({ ...current, [field === 'pickup_address' ? 'pickup' : 'dropoff']: null }));
    setActiveSuggestionField(field);
    setMessage('');
  }

  async function commitAddress(field) {
    const address = form[field]?.trim();
    const pointName = field === 'pickup_address' ? 'pickup' : 'dropoff';
    if (!address || address.length < 3 || points[pointName]) return;
    try {
      const point = await geocode(address);
      setPoints((current) => current[pointName] ? current : { ...current, [pointName]: point });
    } catch (error) { setMessage(error.message); }
  }

  function chooseSuggestion(field, suggestion) {
    const pointName = field === 'pickup_address' ? 'pickup' : 'dropoff';
    setForm((current) => ({ ...current, [field]: suggestion.display_name }));
    setSuggestions((current) => ({ ...current, [field]: [] }));
    setActiveSuggestionField('');
    setPoints((current) => ({ ...current, [pointName]: { lat: Number(suggestion.lat), lng: Number(suggestion.lon), label: suggestion.display_name } }));
    setMessage('');
  }

  async function locateBothAddresses() {
    if (!form.pickup_address.trim() || !form.dropoff_address.trim()) throw new Error('Enter both addresses first.');
    setMessage('Finding addresses…');
    const [pickup, dropoff] = await Promise.all([points.pickup || geocode(form.pickup_address), points.dropoff || geocode(form.dropoff_address)]);
    setPoints({ pickup, dropoff });
    // Save the full address the map found, not only what was typed.
    setForm((current) => ({ pickup_address: pickup.label || current.pickup_address, dropoff_address: dropoff.label || current.dropoff_address }));
    setMessage('');
  }

  function useMyLocation() {
    if (!navigator.geolocation) { setMessage('Location is not supported by this browser.'); return; }
    setLocating(true);
    setMessage('Requesting your location…');
    navigator.geolocation.getCurrentPosition(async ({ coords }) => {
      const point = { lat: coords.latitude, lng: coords.longitude };
      const label = await reverseGeocode(point);
      setForm((current) => ({ ...current, pickup_address: label }));
      setPoints((current) => ({ ...current, pickup: { ...point, label } }));
      setMessage('Your current location is the pickup.');
      setLocating(false);
    }, (error) => {
      setLocating(false);
      setMessage(error.code === error.PERMISSION_DENIED ? 'Location permission was denied. You can type the address instead.' : 'Could not get your current location.');
    }, { enableHighAccuracy: true, timeout: 10000, maximumAge: 60000 });
  }

  async function moveMapPoint(pointName, { lat, lng }) {
    const point = { lat, lng };
    setPoints((current) => ({ ...current, [pointName]: { ...point, label: '' } }));
    const label = await reverseGeocode(point);
    setForm((current) => ({ ...current, [pointName === 'pickup' ? 'pickup_address' : 'dropoff_address']: label }));
  }

  function confirmPoint(step, point) {
    setPoints((current) => ({ ...current, [step]: point }));
    if (point.label) setForm((current) => ({ ...current, [step === 'pickup' ? 'pickup_address' : 'dropoff_address']: point.label }));
    setConfirmStep(step === 'pickup' ? 'dropoff' : null);
  }

  function cardAdded(nextCards, added) {
    const usable = nextCards.filter((card) => !card.expired);
    setCards(usable);
    const created = usable.find((card) => card.last4 === added.last4 && card.brand === added.brand && !cards.some((old) => old.id === card.id));
    if (created) setPaymentMethod(`card:${created.id}`);
    setAddingCard(false);
  }

  async function addPhotos(fileList) {
    const files = [...fileList].slice(0, MAX_PHOTOS - photos.length);
    if (photoInput.current) photoInput.current.value = '';
    for (const file of files) {
      const id = `${Date.now()}-${Math.random()}`;
      const preview = URL.createObjectURL(file);
      setPhotos((current) => [...current, { id, preview, uploading: true }]);
      try {
        const blob = await shrinkPhoto(file);
        const uploaded = await uploadTripPhoto(blob);
        setPhotos((current) => current.map((photo) => photo.id === id ? { ...photo, path: uploaded.path, uploading: false } : photo));
      } catch (error) {
        setPhotos((current) => current.map((photo) => photo.id === id ? { ...photo, uploading: false, error: error.message } : photo));
      }
    }
  }

  function removePhoto(id) {
    setPhotos((current) => current.filter((item) => item.id !== id));
  }

  const setExtra = (patch) => setExtras((current) => ({ ...current, ...patch }));

  async function handleSubmit(event) {
    event.preventDefault();
    if (saving) return;
    setMessage('');
    if (!points.pickup || !points.dropoff) {
      try { await locateBothAddresses(); } catch (error) { setMessage(error.message); }
      return;
    }
    const option = quote?.options.find((item) => item.vehicle_type === vehicleType);
    if (!option) { setMessage(quoting ? 'Still calculating your price…' : 'We need a price before you can request.'); return; }
    if (itemsDescription.trim().length < 3) { setMessage('Tell the driver what you need moved.'); return; }
    if (!phoneVerified) { setMessage('Verify your phone number so your driver can reach you.'); return; }
    if (photos.some((photo) => photo.uploading)) { setMessage('Wait for the photos to finish uploading.'); return; }
    setSaving(true);
    try {
      const result = await createTrip({
        pickup_address: form.pickup_address, dropoff_address: form.dropoff_address, vehicle_type: vehicleType,
        pickup_lat: points.pickup.lat, pickup_lng: points.pickup.lng, dropoff_lat: points.dropoff.lat, dropoff_lng: points.dropoff.lng,
        quoted_price: option.price,
        payment_method: paymentMethod.startsWith('card:') ? 'demo_card' : paymentMethod,
        ...(paymentMethod.startsWith('card:') ? { payment_card_id: paymentMethod.slice(5) } : {}),
        items_description: itemsDescription,
        driver_notes: driverNotes,
        photo_paths: photos.filter((photo) => photo.path).map((photo) => photo.path),
        ...extras,
      });
      onRequested?.(result.data);
    } catch (error) {
      if (error.code === 'PRICE_CHANGED' && error.data) setQuote(error.data);
      setMessage(error.message);
    } finally {
      setSaving(false);
    }
  }

  const selected = quote?.options.find((item) => item.vehicle_type === vehicleType);

  return (
    <>
    <form className="request-form" onSubmit={handleSubmit}>
      <div className="form-heading"><span className="eyebrow">CUSTOMER</span><h2>Request a haul</h2></div>
      <label className="address-field">Pickup address<input name="pickup_address" value={form.pickup_address} onChange={updateAddress} onFocus={() => setActiveSuggestionField('pickup_address')} onBlur={() => { window.setTimeout(() => setActiveSuggestionField(''), 150); commitAddress('pickup_address'); }} placeholder="Where should we pick it up?" maxLength={300} required />{activeSuggestionField === 'pickup_address' && suggestions.pickup_address.length > 0 && <SuggestionList field="pickup_address" suggestions={suggestions.pickup_address} onSelect={chooseSuggestion} />}</label>
      <button type="button" className="location-button" onClick={useMyLocation} disabled={locating}>{locating ? 'Finding your location…' : 'Use my current location for pickup'}</button>
      <label className="address-field">Drop-off address<input name="dropoff_address" value={form.dropoff_address} onChange={updateAddress} onFocus={() => setActiveSuggestionField('dropoff_address')} onBlur={() => { window.setTimeout(() => setActiveSuggestionField(''), 150); commitAddress('dropoff_address'); }} placeholder="Where should we take it?" maxLength={300} required />{activeSuggestionField === 'dropoff_address' && suggestions.dropoff_address.length > 0 && <SuggestionList field="dropoff_address" suggestions={suggestions.dropoff_address} onSelect={chooseSuggestion} />}</label>
      {!(points.pickup && points.dropoff) && <button type="button" className="map-button" onClick={() => locateBothAddresses().then(() => setConfirmStep('pickup')).catch((error) => setMessage(error.message))}>Show route and prices</button>}
      {points.pickup && points.dropoff && <button type="button" className="location-button adjust-spots-button" onClick={() => setConfirmStep('pickup')}>Adjust pickup and drop-off spots</button>}
      {points.pickup && points.dropoff && <div className="map-point-controls"><span>Tap the map or drag a pin to set the exact spot</span><button type="button" className={mapPointMode === 'pickup' ? 'selected' : ''} onClick={() => setMapPointMode('pickup')}>Pickup</button><button type="button" className={mapPointMode === 'dropoff' ? 'selected' : ''} onClick={() => setMapPointMode('dropoff')}>Drop-off</button></div>}
      <AddressMap pickup={points.pickup} dropoff={points.dropoff} geometry={quote?.geometry || []} editable={Boolean(points.pickup && points.dropoff)} onMapClick={(latlng) => moveMapPoint(mapPointMode, latlng)} onMarkerDrag={moveMapPoint} />
      {!phoneVerified && <fieldset className="items-section phone-required">
        <legend>Your phone number</legend>
        <small className="field-hint">Your driver will call or text this number about the pickup. We confirm it with a code.</small>
        <PhoneVerify phone={phone} onPhoneChange={setPhone} verified={false} onVerified={(digits, data) => onUserUpdated?.({ phone: digits, phone_verified_at: new Date().toISOString(), ...(data?.email_verified_at ? { email_verified_at: data.email_verified_at } : {}) })} />
      </fieldset>}
      <fieldset className="items-section">
        <legend>What are we moving?</legend>
        <textarea value={itemsDescription} onChange={(event) => setItemsDescription(event.target.value)} maxLength={500} rows={3} placeholder="e.g. 1 three-seat sofa, 2 boxes, a queen mattress" aria-label="What are we moving" required />
        <div className="photo-strip">
          {photos.map((photo) => <div key={photo.id} className={`photo-thumb ${photo.error ? 'has-error' : ''}`}>
            <img src={photo.preview} alt="Item to move" />
            {photo.uploading && <span className="photo-status">Uploading…</span>}
            {photo.error && <span className="photo-status" title={photo.error}>Failed</span>}
            <button type="button" aria-label="Remove photo" onClick={() => removePhoto(photo.id)}>×</button>
          </div>)}
          {photos.length < MAX_PHOTOS && <button type="button" className="photo-add" onClick={() => photoInput.current?.click()}><Icon name="plus" size={20} /><span>{photos.length ? 'Add photo' : 'Add photos'}</span></button>}
          <input ref={photoInput} type="file" accept="image/*" multiple hidden onChange={(event) => addPhotos(event.target.files)} />
        </div>
        <small className="field-hint">Photos help drivers know what fits (up to {MAX_PHOTOS}).</small>
        <div className="stairs-grid">
          <StairsField label="Stairs at pickup" stairs={extras.pickup_stairs} elevator={extras.pickup_elevator} onChange={(stairs, elevator) => setExtra({ pickup_stairs: stairs, pickup_elevator: elevator })} />
          <StairsField label="Stairs at drop-off" stairs={extras.dropoff_stairs} elevator={extras.dropoff_elevator} onChange={(stairs, elevator) => setExtra({ dropoff_stairs: stairs, dropoff_elevator: elevator })} />
        </div>
        <label className="toggle-row"><input type="checkbox" checked={extras.needs_help} onChange={(event) => setExtra({ needs_help: event.target.checked })} /><span><strong>I need help loading and unloading</strong><small>The driver lends a hand · +$20</small></span></label>
        <label className="notes-field">Notes for the driver (optional)<textarea value={driverNotes} onChange={(event) => setDriverNotes(event.target.value)} maxLength={500} rows={2} placeholder="Gate code, parking, where the items are…" /></label>
      </fieldset>
      {quote && <p className="route-summary">{quote.distance_miles.toFixed(1)} miles · about {quote.duration_minutes} min drive{quote.route_source === 'estimate' ? ' (estimated)' : ''}</p>}
      {points.pickup && points.dropoff && !samePlace && <div className="vehicle-options" role="radiogroup" aria-label="Choose a vehicle">
        {(quote?.options || []).map((option) => <button type="button" role="radio" aria-checked={vehicleType === option.vehicle_type} key={option.vehicle_type} className={`vehicle-option ${vehicleType === option.vehicle_type ? 'selected' : ''}`} onClick={() => setVehicleType(option.vehicle_type)}>
          <span className="vehicle-option-icon"><Icon name="truck" size={20} /></span>
          <span className="vehicle-option-copy"><strong>{option.label}</strong><small>{option.capacity}</small></span>
          <strong className="vehicle-option-price">{quoting ? '…' : money(option.price)}</strong>
        </button>)}
        {!quote && quoting && <p className="quote-loading">Calculating prices…</p>}
      </div>}
      {quote && <div className="payment-choice">
        <span className="payment-choice-label">Payment</span>
        <div className="payment-options" role="radiogroup" aria-label="Payment method">
          {cards.map((card) => { const value = `card:${card.id}`; return <button type="button" role="radio" aria-checked={paymentMethod === value} key={value} className={paymentMethod === value ? 'selected' : ''} onClick={() => setPaymentMethod(value)}><BrandMark brand={card.brand} /> •••• {card.last4}</button>; })}
          {Object.entries(PAYMENT_LABELS).filter(([value]) => value !== 'demo_card' || cards.length === 0).map(([value, label]) => <button type="button" role="radio" aria-checked={paymentMethod === value} key={value} className={paymentMethod === value ? 'selected' : ''} onClick={() => setPaymentMethod(value)}>{label}</button>)}
          <button type="button" className="add-payment-option" onClick={() => setAddingCard(true)}>+ Add card</button>
        </div>
        <small>Simulated payment — no real money is charged. You pay on delivery; cancelling is free until your driver starts driving, then a ${(quote.cancellation_fee ?? 10).toFixed(2)} fee applies.</small>
      </div>}
      <div className="request-actions"><div className="estimate"><span>{selected ? `${selected.label} · upfront price${selected.extras_price ? ` (incl. ${money(selected.extras_price)} stairs/help)` : ''}` : 'Upfront price'}</span><strong>{selected && !quoting ? money(selected.price) : '—'}</strong></div>
        <button className="primary-button" disabled={saving || quoting || (points.pickup && points.dropoff && !selected)}>{saving ? 'Requesting…' : selected ? `Request ${selected.label}` : 'Continue'}</button></div>
      {message && <p className="form-message" role="alert">{message}</p>}
    </form>
      {confirmStep && <ConfirmLocation step={confirmStep} points={points} onConfirm={confirmPoint} onBack={() => setConfirmStep('pickup')} onClose={() => setConfirmStep(null)} />}
      <Sheet open={addingCard} onClose={() => setAddingCard(false)} labelledBy="add-card-title" historyKey="add-card">
        <div className="add-card-sheet"><h2 id="add-card-title">Add a card</h2><AddCardForm onAdded={cardAdded} onCancel={() => setAddingCard(false)} /></div>
      </Sheet>
    </>
  );
}

function StairsField({ label, stairs, elevator, onChange }) {
  return <div className="stairs-field">
    <span>{label}</span>
    <select value={stairs} onChange={(event) => onChange(Number(event.target.value), elevator)} aria-label={label}>
      <option value={0}>None (ground floor)</option>
      {[1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((flights) => <option key={flights} value={flights}>{flights} {flights === 1 ? 'flight' : 'flights'}</option>)}
    </select>
    {stairs > 0 && <label className="elevator-check"><input type="checkbox" checked={elevator} onChange={(event) => onChange(stairs, event.target.checked)} />There's an elevator</label>}
    <small>{stairs > 0 && !elevator ? `+$${stairs * 5}` : 'No stairs fee'}</small>
  </div>;
}

function SuggestionList({ field, suggestions, onSelect }) {
  return <div className="address-suggestions" role="listbox">{suggestions.map((suggestion) => <button type="button" key={suggestion.place_id} onMouseDown={() => onSelect(field, suggestion)}>{suggestion.display_name}</button>)}</div>;
}

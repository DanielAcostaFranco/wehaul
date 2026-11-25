import { useEffect, useMemo, useState } from 'react';
import Icon from './Icon.jsx';
import WeHaulLogo from './WeHaulLogo.jsx';
import { checkPhoneVerification, startPhoneVerification, submitDriverOnboarding } from '../services/api.js';

// Uber-style driver sign-up: one question group per screen, progress at the top,
// nothing reaches the job board until every step is done.

const US_STATES = ['AL', 'AK', 'AZ', 'AR', 'CA', 'CO', 'CT', 'DE', 'DC', 'FL', 'GA', 'HI', 'ID', 'IL', 'IN', 'IA', 'KS', 'KY', 'LA', 'ME', 'MD', 'MA', 'MI', 'MN', 'MS', 'MO', 'MT', 'NE', 'NV', 'NH', 'NJ', 'NM', 'NY', 'NC', 'ND', 'OH', 'OK', 'OR', 'PA', 'RI', 'SC', 'SD', 'TN', 'TX', 'UT', 'VT', 'VA', 'WA', 'WV', 'WI', 'WY'];
const RADII = [10, 25, 50];
const VEHICLES = [
  { type: 'small_cargo_suv', label: 'Cargo SUV', copy: 'Boxes, chairs, small furniture' },
  { type: 'standard_pickup', label: 'Pickup truck', copy: 'Couches, appliances, mattresses' },
  { type: 'van_trailer', label: 'Van or trailer', copy: 'Multiple large items, small moves' },
];
const STEPS = ['welcome', 'phone', 'area', 'vehicle', 'license', 'review'];
const DRAFT_KEY = 'wehaul_driver_onboarding';
const thisYear = new Date().getFullYear();
const YEARS = Array.from({ length: thisYear + 2 - 1995 }, (_, index) => thisYear + 1 - index);

function readDraft() {
  try { return JSON.parse(sessionStorage.getItem(DRAFT_KEY) || 'null'); } catch { return null; }
}

function formatPhone(value) {
  const digits = value.replace(/\D/g, '').replace(/^1(?=\d{10})/, '').slice(0, 10);
  if (digits.length < 4) return digits;
  if (digits.length < 7) return `(${digits.slice(0, 3)}) ${digits.slice(3)}`;
  return `(${digits.slice(0, 3)}) ${digits.slice(3, 6)}-${digits.slice(6)}`;
}

function cityFromAddress(address = {}, fallback = '') {
  const name = address.city || address.town || address.village || address.municipality || address.hamlet || address.county;
  return [name, address.state].filter(Boolean).join(', ') || fallback;
}

export default function DriverOnboarding({ user, profile, onComplete, onLogout }) {
  const saved = readDraft();
  const [step, setStep] = useState(saved?.step && STEPS.includes(saved.step) ? saved.step : 'welcome');
  const [form, setForm] = useState(() => ({
    phone: formatPhone(profile?.phone || user.phone || ''),
    home_city: '', home_lat: null, home_lng: null, service_radius_miles: 25,
    vehicle: { type: '', year: '', make: '', model: '', color: '', license_plate: '', plate_state: '' },
    license: { number: '', state: '', expires_on: '' },
    agree_terms: false, background_check_consent: false,
    ...(saved?.form || {}),
  }));
  const [errors, setErrors] = useState({});
  const [message, setMessage] = useState('');
  const [saving, setSaving] = useState(false);
  const [done, setDone] = useState(null);
  // The phone number the server has confirmed by text code (digits only).
  const [verifiedPhone, setVerifiedPhone] = useState(profile?.phone_verified ? profile.phone : '');
  const phoneDigits = form.phone.replace(/\D/g, '');
  const phoneVerified = Boolean(verifiedPhone) && verifiedPhone === phoneDigits;

  // Keep progress if the page reloads (never the license number).
  useEffect(() => {
    try { sessionStorage.setItem(DRAFT_KEY, JSON.stringify({ step, form: { ...form, license: { ...form.license, number: '' } } })); } catch { /* storage unavailable */ }
  }, [step, form]);
  useEffect(() => { window.scrollTo(0, 0); setMessage(''); }, [step]);

  const index = STEPS.indexOf(step);
  const set = (patch) => setForm((current) => ({ ...current, ...patch }));
  const setVehicle = (patch) => setForm((current) => ({ ...current, vehicle: { ...current.vehicle, ...patch } }));
  const setLicense = (patch) => setForm((current) => ({ ...current, license: { ...current.license, ...patch } }));

  function check(current) {
    const next = {};
    const today = new Date().toISOString().slice(0, 10);
    if (current === 'phone') {
      if (phoneDigits.length !== 10) next.phone = 'Enter a 10-digit US phone number.';
      else if (!phoneVerified) next.phone = 'Verify your number with the text code to continue.';
    }
    if (current === 'area') {
      if (form.home_lat == null || !form.home_city) next.home_city = 'Use your location or pick your city from the list.';
    }
    if (current === 'vehicle') {
      const v = form.vehicle;
      if (!v.type) next.vehicle_type = 'Choose your vehicle type.';
      if (!v.year) next.vehicle_year = 'Choose the year.';
      if (!v.make.trim()) next.vehicle_make = 'Enter the make.';
      if (!v.model.trim()) next.vehicle_model = 'Enter the model.';
      if (!v.color.trim()) next.vehicle_color = 'Enter the color.';
      if (v.license_plate.replace(/[^a-z0-9]/gi, '').length < 2) next.license_plate = 'Enter the license plate.';
      if (!v.plate_state) next.plate_state = 'Choose the state.';
    }
    if (current === 'license') {
      const l = form.license;
      if (l.number.replace(/[^a-z0-9]/gi, '').length < 4) next.license_number = 'Enter your license number.';
      if (!l.state) next.license_state = 'Choose the issuing state.';
      if (!l.expires_on) next.license_expires_on = 'Enter the expiration date.';
      else if (l.expires_on <= today) next.license_expires_on = 'This license is expired. You need a valid license to drive.';
    }
    if (current === 'review') {
      if (!form.agree_terms) next.agree_terms = 'Accept the driver terms to continue.';
      if (!form.background_check_consent) next.background_check_consent = 'Consent to the background check to continue.';
    }
    setErrors(next);
    return Object.keys(next).length === 0;
  }

  async function next() {
    if (!check(step)) return;
    if (step !== 'review') { setStep(STEPS[index + 1]); return; }
    setSaving(true);
    setMessage('');
    try {
      const result = await submitDriverOnboarding({ ...form, vehicle: { ...form.vehicle, year: Number(form.vehicle.year) } });
      sessionStorage.removeItem(DRAFT_KEY);
      setDone(result.data);
    } catch (error) {
      const fieldErrors = error.data?.errors;
      if (fieldErrors) {
        setErrors(fieldErrors);
        const first = Object.keys(fieldErrors)[0];
        const owner = first.startsWith('vehicle') || ['license_plate', 'plate_state'].includes(first) ? 'vehicle' : first.startsWith('license') ? 'license' : first === 'phone' ? 'phone' : ['home_city', 'service_radius_miles'].includes(first) ? 'area' : 'review';
        setStep(owner);
      }
      setMessage(error.message);
    } finally { setSaving(false); }
  }

  function back() {
    setErrors({});
    if (index > 0) setStep(STEPS[index - 1]);
  }

  if (done) {
    return <OnboardingShell onLogout={onLogout} progress={1}>
      <div className="onboard-done">
        <span className="onboard-done-icon"><Icon name="check" size={34} /></span>
        <h1>You're ready to drive</h1>
        <p>Your account is set up to receive jobs within {form.service_radius_miles} miles of {form.home_city.split(',')[0]} in your {VEHICLES.find((item) => item.type === form.vehicle.type)?.label.toLowerCase()}.</p>
        <div className="onboard-summary">
          <Row label="Vehicle" value={`${form.vehicle.year} ${form.vehicle.make} ${form.vehicle.model} · ${form.vehicle.color}`} />
          <Row label="Plate" value={`${done.vehicle?.license_plate || form.vehicle.license_plate.toUpperCase()} (${form.vehicle.plate_state})`} />
          <Row label="Background check" value="Approved (simulated)" />
        </div>
        <button className="primary-button onboard-primary" onClick={() => onComplete(done, { goOnline: true })}>Go online now</button>
        <button className="onboard-link" onClick={() => onComplete(done, { goOnline: false })}>Go to my dashboard</button>
      </div>
    </OnboardingShell>;
  }

  return <OnboardingShell onLogout={onLogout} onBack={index > 0 ? back : null} progress={index / (STEPS.length - 1)} stepLabel={index > 0 ? `Step ${index} of ${STEPS.length - 1}` : ''}>
    {step === 'welcome' && <section className="onboard-step">
      <span className="eyebrow">DRIVE WITH WEHAUL</span>
      <h1>Hi {user.full_name?.split(' ')[0] || 'there'}, let's get you on the road</h1>
      <p>Earn by hauling furniture and bulky items near you. Setup takes about 3 minutes.</p>
      <ul className="onboard-checklist">
        <li><Icon name="pin" size={20} /><div><strong>Where you'll drive</strong><span>Your city and how far you'll go</span></div></li>
        <li><Icon name="truck" size={20} /><div><strong>Your vehicle</strong><span>Type, year, make, model, and plate</span></div></li>
        <li><Icon name="check" size={20} /><div><strong>Your driver's license</strong><span>Valid, not expired</span></div></li>
      </ul>
    </section>}

    {step === 'phone' && <section className="onboard-step">
      <h1>What's your phone number?</h1>
      <p>Customers and WeHaul use it to reach you during a job.</p>
      <PhoneVerify phone={form.phone} onPhoneChange={(phone) => { set({ phone }); setErrors({}); }} verified={phoneVerified} onVerified={(digits) => { setVerifiedPhone(digits); setErrors({}); }} error={errors.phone} />
      <p className="onboard-note">Signed in as {user.email}</p>
    </section>}

    {step === 'area' && <AreaStep form={form} set={set} errors={errors} />}

    {step === 'vehicle' && <section className="onboard-step">
      <h1>Tell us about your vehicle</h1>
      <p>Customers see this so they know what's coming. You'll get jobs that fit it.</p>
      <div className="onboard-options" role="radiogroup" aria-label="Vehicle type">
        {VEHICLES.map((item) => <button type="button" role="radio" aria-label={item.label} aria-checked={form.vehicle.type === item.type} key={item.type} className={`onboard-option ${form.vehicle.type === item.type ? 'selected' : ''}`} onClick={() => setVehicle({ type: item.type })}><Icon name="truck" size={22} /><span><strong>{item.label}</strong><small>{item.copy}</small></span></button>)}
      </div>
      {errors.vehicle_type && <p className="field-error">{errors.vehicle_type}</p>}
      <div className="onboard-grid">
        <Field label="Year" error={errors.vehicle_year}><select value={form.vehicle.year} onChange={(event) => setVehicle({ year: event.target.value })}><option value="">Year</option>{YEARS.map((year) => <option key={year} value={year}>{year}</option>)}</select></Field>
        <Field label="Color" error={errors.vehicle_color}><input value={form.vehicle.color} onChange={(event) => setVehicle({ color: event.target.value })} placeholder="White" maxLength={40} autoComplete="off" /></Field>
        <Field label="Make" error={errors.vehicle_make}><input value={form.vehicle.make} onChange={(event) => setVehicle({ make: event.target.value })} placeholder="Ford" maxLength={40} autoComplete="off" /></Field>
        <Field label="Model" error={errors.vehicle_model}><input value={form.vehicle.model} onChange={(event) => setVehicle({ model: event.target.value })} placeholder="F-150" maxLength={40} autoComplete="off" /></Field>
        <Field label="License plate" error={errors.license_plate}><input value={form.vehicle.license_plate} onChange={(event) => setVehicle({ license_plate: event.target.value.toUpperCase() })} placeholder="1A 23456" maxLength={12} autoCapitalize="characters" autoComplete="off" /></Field>
        <Field label="Plate state" error={errors.plate_state}><StateSelect value={form.vehicle.plate_state} onChange={(plate_state) => setVehicle({ plate_state })} /></Field>
      </div>
    </section>}

    {step === 'license' && <section className="onboard-step">
      <h1>Your driver's license</h1>
      <p>You need a valid, unexpired license to haul with WeHaul.</p>
      <Field label="License number" error={errors.license_number} hint="We only keep the last 4 characters."><input value={form.license.number} onChange={(event) => setLicense({ number: event.target.value.toUpperCase() })} maxLength={20} autoComplete="off" autoCapitalize="characters" /></Field>
      <div className="onboard-grid">
        <Field label="Issuing state" error={errors.license_state}><StateSelect value={form.license.state} onChange={(state) => setLicense({ state })} /></Field>
        <Field label="Expiration date" error={errors.license_expires_on}><input type="date" value={form.license.expires_on} min={new Date().toISOString().slice(0, 10)} onChange={(event) => setLicense({ expires_on: event.target.value })} /></Field>
      </div>
    </section>}

    {step === 'review' && <section className="onboard-step">
      <h1>Review and agree</h1>
      <p>Check your details. You can change your vehicles later in My fleet.</p>
      <div className="onboard-summary">
        <Row label="Phone" value={form.phone} onEdit={() => setStep('phone')} />
        <Row label="Area" value={`${form.home_city} · ${form.service_radius_miles} mi`} onEdit={() => setStep('area')} />
        <Row label="Vehicle" value={`${form.vehicle.year} ${form.vehicle.make} ${form.vehicle.model} · ${form.vehicle.color}`} onEdit={() => setStep('vehicle')} />
        <Row label="Plate" value={`${form.vehicle.license_plate} (${form.vehicle.plate_state})`} onEdit={() => setStep('vehicle')} />
        <Row label="License" value={`${form.license.state} ••••${form.license.number.replace(/[^a-z0-9]/gi, '').slice(-4)} · expires ${form.license.expires_on}`} onEdit={() => setStep('license')} />
        <Row label="Payouts" value="Simulated: 80% of each paid job" />
      </div>
      <label className={`onboard-consent ${errors.background_check_consent ? 'has-error' : ''}`}><input type="checkbox" checked={form.background_check_consent} onChange={(event) => set({ background_check_consent: event.target.checked })} /><span>I consent to a background and driving-record check. <em>In this demo the check is simulated and approved right away.</em></span></label>
      <label className={`onboard-consent ${errors.agree_terms ? 'has-error' : ''}`}><input type="checkbox" checked={form.agree_terms} onChange={(event) => set({ agree_terms: event.target.checked })} /><span>I'm at least 18, my vehicle is insured and registered, and I agree to the WeHaul <a href="/terms.html" target="_blank" rel="noreferrer">terms</a> and <a href="/privacy.html" target="_blank" rel="noreferrer">privacy policy</a>.</span></label>
      {(errors.agree_terms || errors.background_check_consent) && <p className="field-error">{errors.background_check_consent || errors.agree_terms}</p>}
    </section>}

    {message && <p className="form-message onboard-message" role="alert">{message}</p>}
    <div className="onboard-actions">
      <button className="primary-button onboard-primary" onClick={next} disabled={saving}>{saving ? 'Saving…' : step === 'welcome' ? 'Get started' : step === 'review' ? 'Submit' : 'Continue'}</button>
    </div>
  </OnboardingShell>;
}

// Text a 6-digit code and confirm it. In demo mode the API returns the code and
// we show it as a simulated text message, like the simulated payments.
function PhoneVerify({ phone, onPhoneChange, verified, onVerified, error }) {
  const [sent, setSent] = useState(null); // { phone, provider, demo_code }
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState('');
  const [message, setMessage] = useState('');
  const [resendIn, setResendIn] = useState(0);
  const digits = phone.replace(/\D/g, '');
  const codeSentToThis = sent && sent.phone === digits;

  useEffect(() => {
    if (resendIn <= 0) return undefined;
    const timer = window.setTimeout(() => setResendIn((value) => value - 1), 1000);
    return () => window.clearTimeout(timer);
  }, [resendIn]);

  async function sendCode() {
    if (digits.length !== 10) { setMessage('Enter a 10-digit US mobile number.'); return; }
    setBusy('send');
    setMessage('');
    setCode('');
    try {
      const { data } = await startPhoneVerification(digits);
      if (data.status === 'already_verified') { onVerified(digits); return; }
      setSent({ phone: digits, provider: data.provider, demo_code: data.demo_code });
      setResendIn(data.resend_in || 30);
    } catch (err) {
      setMessage(err.message);
      if (err.data?.retry_in) setResendIn(err.data.retry_in);
    } finally { setBusy(''); }
  }

  async function verify(value = code) {
    if (value.length !== 6) { setMessage('Enter the 6-digit code.'); return; }
    setBusy('check');
    setMessage('');
    try {
      await checkPhoneVerification(digits, value);
      onVerified(digits);
      setSent(null);
    } catch (err) {
      setMessage(err.message);
      setCode('');
      if (err.code === 'CODE_EXPIRED' || err.code === 'TOO_MANY_ATTEMPTS') setSent(null);
    } finally { setBusy(''); }
  }

  function changeCode(value) {
    const next = value.replace(/\D/g, '').slice(0, 6);
    setCode(next);
    if (next.length === 6) verify(next);
  }

  return <div className="phone-verify">
    {codeSentToThis && sent.demo_code && <div className="sms-preview" role="status">
      <div className="sms-preview-top"><strong>Messages</strong><span>now</span></div>
      <p>WeHaul: Your verification code is <b>{sent.demo_code}</b>. It expires in 10 minutes.</p>
      <small>Simulated text message (demo). No real SMS was sent.</small>
    </div>}
    <Field label="Mobile number" error={error && !codeSentToThis ? error : ''}>
      <div className="phone-row">
        <input type="tel" inputMode="tel" autoComplete="tel-national" value={phone} onChange={(event) => { onPhoneChange(formatPhone(event.target.value)); setSent(null); setMessage(''); }} placeholder="(208) 555-0100" disabled={busy === 'check'} />
        {verified && <span className="verified-badge"><Icon name="check" size={16} />Verified</span>}
      </div>
    </Field>
    {!verified && !codeSentToThis && <button type="button" className="onboard-location" onClick={sendCode} disabled={busy === 'send' || digits.length !== 10 || resendIn > 0}>{busy === 'send' ? 'Sending…' : resendIn > 0 ? `Text me a code (${resendIn}s)` : 'Text me a code'}</button>}
    {!verified && codeSentToThis && <div className="code-entry">
      <p>Enter the 6-digit code we texted to <strong>{phone}</strong>.</p>
      <input className="code-input" value={code} onChange={(event) => changeCode(event.target.value)} inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]*" maxLength={6} placeholder="••••••" aria-label="6-digit code" autoFocus disabled={busy === 'check'} />
      <div className="code-actions">
        <button type="button" onClick={sendCode} disabled={resendIn > 0 || busy === 'send'}>{resendIn > 0 ? `Resend code in ${resendIn}s` : 'Resend code'}</button>
        <button type="button" onClick={() => { setSent(null); setCode(''); setMessage(''); }}>Change number</button>
      </div>
      {busy === 'check' && <p className="form-hint">Checking…</p>}
    </div>}
    {(message || (error && codeSentToThis)) && <p className="field-error" role="alert">{message || error}</p>}
  </div>;
}

function AreaStep({ form, set, errors }) {
  const [query, setQuery] = useState('');
  const [results, setResults] = useState([]);
  const [locating, setLocating] = useState(false);
  const [lookupError, setLookupError] = useState('');

  useEffect(() => {
    const text = query.trim();
    if (text.length < 2) { setResults([]); return undefined; }
    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      try {
        const params = new URLSearchParams({ format: 'jsonv2', addressdetails: '1', limit: '5', countrycodes: 'us', q: text });
        const response = await fetch(`https://nominatim.openstreetmap.org/search?${params}`, { headers: { Accept: 'application/json' }, signal: controller.signal });
        if (!response.ok) throw new Error('City search is unavailable right now.');
        setResults(await response.json());
        setLookupError('');
      } catch (error) { if (error.name !== 'AbortError') setLookupError(error.message); }
    }, 350);
    return () => { window.clearTimeout(timer); controller.abort(); };
  }, [query]);

  function useMyLocation() {
    if (!navigator.geolocation) { setLookupError('This browser cannot share location. Search for your city instead.'); return; }
    setLocating(true);
    setLookupError('');
    navigator.geolocation.getCurrentPosition(async ({ coords }) => {
      try {
        const response = await fetch(`https://nominatim.openstreetmap.org/reverse?format=jsonv2&zoom=10&lat=${coords.latitude}&lon=${coords.longitude}`, { headers: { Accept: 'application/json' } });
        const result = response.ok ? await response.json() : {};
        set({ home_city: cityFromAddress(result.address, 'Current location'), home_lat: coords.latitude, home_lng: coords.longitude });
      } catch {
        set({ home_city: 'Current location', home_lat: coords.latitude, home_lng: coords.longitude });
      } finally { setLocating(false); }
    }, (error) => {
      setLocating(false);
      setLookupError(error.code === error.PERMISSION_DENIED ? 'Location is blocked. Allow it in your browser settings, or search for your city.' : 'Could not get your location. Search for your city instead.');
    }, { enableHighAccuracy: false, timeout: 12000, maximumAge: 300000 });
  }

  function choose(result) {
    set({ home_city: cityFromAddress(result.address, result.display_name.split(',').slice(0, 2).join(',')), home_lat: Number(result.lat), home_lng: Number(result.lon) });
    setQuery('');
    setResults([]);
  }

  return <section className="onboard-step">
    <h1>Where will you drive?</h1>
    <p>You'll get requests with pickups near this city. WeHaul also uses your location during jobs so customers can follow the delivery.</p>
    {form.home_lat != null && form.home_city
      ? <div className="onboard-picked"><Icon name="pin" size={20} /><strong>{form.home_city}</strong><button type="button" onClick={() => set({ home_city: '', home_lat: null, home_lng: null })}>Change</button></div>
      : <>
        <button type="button" className="onboard-location" onClick={useMyLocation} disabled={locating}><Icon name="pin" size={20} />{locating ? 'Finding you…' : 'Use my current location'}</button>
        <div className="or-divider"><span>or search</span></div>
        <div className="onboard-search">
          <input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="City or ZIP code" aria-label="Search city or ZIP code" autoComplete="off" />
          {results.length > 0 && <div className="onboard-results" role="listbox">{results.map((result) => <button type="button" role="option" key={result.place_id} onClick={() => choose(result)}>{result.display_name}</button>)}</div>}
        </div>
      </>}
    {(errors.home_city || lookupError) && <p className="field-error">{errors.home_city || lookupError}</p>}
    <h2 className="onboard-subhead">How far will you go for a pickup?</h2>
    <div className="onboard-chips" role="radiogroup" aria-label="Pickup distance">{RADII.map((radius) => <button type="button" role="radio" aria-checked={form.service_radius_miles === radius} key={radius} className={form.service_radius_miles === radius ? 'selected' : ''} onClick={() => set({ service_radius_miles: radius })}>{radius} mi</button>)}</div>
  </section>;
}

function OnboardingShell({ children, onBack, onLogout, progress, stepLabel }) {
  return <div className="onboard-shell">
    <header className="onboard-header">
      {onBack ? <button className="auth-back" type="button" onClick={onBack} aria-label="Back"><Icon name="chevron" size={20} /><span>Back</span></button> : <WeHaulLogo />}
      <span className="onboard-step-label">{stepLabel}</span>
      <button className="onboard-link" type="button" onClick={onLogout}>Log out</button>
    </header>
    <div className="onboard-progress" aria-hidden="true"><i style={{ width: `${Math.round(progress * 100)}%` }} /></div>
    <main className="onboard-main">{children}</main>
  </div>;
}

function Field({ label, error, hint, children }) {
  return <label className={`onboard-field ${error ? 'has-error' : ''}`}><span>{label}</span>{children}{hint && !error && <small>{hint}</small>}{error && <small className="field-error">{error}</small>}</label>;
}

function StateSelect({ value, onChange }) {
  const options = useMemo(() => US_STATES, []);
  return <select value={value} onChange={(event) => onChange(event.target.value)}><option value="">State</option>{options.map((state) => <option key={state} value={state}>{state}</option>)}</select>;
}

function Row({ label, value, onEdit }) {
  return <div className="onboard-row"><span>{label}</span><strong>{value}</strong>{onEdit && <button type="button" onClick={onEdit}>Edit</button>}</div>;
}

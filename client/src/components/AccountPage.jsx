import { useEffect, useState } from 'react';
import { changePassword, deleteAccount, geoSearch, getCards, requestEmailChange, updateAccount, updateDriverSettings } from '../services/api.js';
import { Field, PhoneVerify, RADII, StateSelect, cityFromAddress, formatPhone } from './DriverOnboarding.jsx';
import { NotificationsToggle } from './NotificationsToggle.jsx';
import { confirmAction } from './ConfirmHost.jsx';
import InstallApp from './InstallApp.jsx';
import { AddCardForm, SavedCardList } from './PaymentCards.jsx';

// The signed-in person's account: profile, phone, email, password, driver
// settings, and deleting the account.
export default function AccountPage({ user, driverProfile, onUserUpdated, onDriverProfileUpdated, onLogout }) {
  const isDriver = user.role === 'driver';
  return <div className="account-page">
    <InstallApp />
    <ProfileSection user={user} onUserUpdated={onUserUpdated} />
    <PhoneSection user={user} onUserUpdated={onUserUpdated} />
    {!isDriver && <PaymentSection />}
    <Section title="Notifications" description={isDriver ? 'Get new jobs and trip changes even when WeHaul is closed.' : 'Know when your driver is assigned, on the way and done — even when WeHaul is closed.'}><NotificationsToggle /></Section>
    <EmailSection user={user} />
    <PasswordSection user={user} />
    {isDriver && driverProfile?.onboarding_complete && <DriverSection profile={driverProfile} onUpdated={onDriverProfileUpdated} />}
    <section className="account-section account-signout"><div><h2>Log out</h2><p className="account-description">Signed in as {user.email}.</p></div><button className="secondary-button" onClick={async () => { if (await confirmAction({ title: 'Log out of WeHaul?', confirmLabel: 'Log out', cancelLabel: 'Stay signed in' })) onLogout(); }}>Log out</button></section>
    <DeleteSection user={user} onDeleted={onLogout} />
    <p className="app-version">WeHaul · simulated payments, no real charges</p>
  </div>;
}

function Section({ title, description, children }) {
  return <section className="account-section"><h2>{title}</h2>{description && <p className="account-description">{description}</p>}{children}</section>;
}

function useAction() {
  const [state, setState] = useState({ busy: false, message: '', tone: '' });
  async function run(action, success) {
    setState({ busy: true, message: '', tone: '' });
    try {
      const result = await action();
      setState({ busy: false, message: typeof success === 'function' ? success(result) : success, tone: 'ok' });
      return result;
    } catch (error) {
      setState({ busy: false, message: error.message, tone: 'error' });
      return null;
    }
  }
  return [state, run];
}

function Status({ state }) {
  if (!state.message) return null;
  return <p className={state.tone === 'ok' ? 'account-ok' : 'form-message'} role={state.tone === 'ok' ? 'status' : 'alert'}>{state.message}</p>;
}

function ProfileSection({ user, onUserUpdated }) {
  const [name, setName] = useState(user.full_name || '');
  const [state, run] = useAction();
  return <Section title="Your profile">
    <form className="account-form" onSubmit={async (event) => { event.preventDefault(); const result = await run(() => updateAccount({ full_name: name }), 'Name saved.'); if (result) onUserUpdated(result.user); }}>
      <Field label="Full name"><input value={name} onChange={(event) => setName(event.target.value)} maxLength={120} autoComplete="name" required /></Field>
      <button className="primary-button" disabled={state.busy || name.trim() === user.full_name}>{state.busy ? 'Saving…' : 'Save name'}</button>
      <Status state={state} />
    </form>
  </Section>;
}

function PhoneSection({ user, onUserUpdated }) {
  const [phone, setPhone] = useState(formatPhone(user.phone || ''));
  const verifiedPhone = user.phone_verified_at ? user.phone : '';
  return <Section title="Phone" description="Your driver or customer can call or text this number during a trip. Changing it needs a new code, which we email you.">
    <PhoneVerify phone={phone} onPhoneChange={setPhone} verified={Boolean(verifiedPhone) && verifiedPhone === phone.replace(/\D/g, '')} onVerified={(digits, data) => onUserUpdated({ phone: digits, phone_verified_at: new Date().toISOString(), ...(data?.email_verified_at ? { email_verified_at: data.email_verified_at } : {}) })} />
  </Section>;
}

function PaymentSection() {
  const [cards, setCards] = useState(null);
  const [adding, setAdding] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => { getCards().then((result) => setCards(result.data)).catch((failure) => { setCards([]); setError(failure.message); }); }, []);
  return <Section title="Payment" description="Cards you can pay for trips with. Payments are simulated — use test numbers only.">
    {cards === null ? <p className="account-description">Loading your cards…</p> : <SavedCardList cards={cards} onChange={setCards} />}
    {error && <p className="form-message" role="alert">{error}</p>}
    {adding
      ? <AddCardForm onAdded={(next) => { setCards(next); setAdding(false); }} onCancel={() => setAdding(false)} />
      : <button type="button" className="secondary-button add-card-button" onClick={() => setAdding(true)}>+ Add a card</button>}
  </Section>;
}

function EmailSection({ user }) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [state, run] = useAction();
  const [devLink, setDevLink] = useState('');
  const hasPassword = !user.google_linked || user.has_password;
  return <Section title="Email" description={`Signed in as ${user.email}${user.email_verified_at ? ' (confirmed)' : ''}.`}>
    <form className="account-form" onSubmit={async (event) => {
      event.preventDefault();
      const result = await run(() => requestEmailChange({ new_email: email, password }), (r) => `We sent a link to ${r.data.pending_email}. Your email changes when you open it.`);
      if (result) { setPassword(''); setDevLink(result.data.dev_link || ''); }
    }}>
      <Field label="New email"><input type="email" value={email} onChange={(event) => setEmail(event.target.value)} autoComplete="email" required /></Field>
      {hasPassword && <Field label="Current password"><input type="password" value={password} onChange={(event) => setPassword(event.target.value)} autoComplete="current-password" /></Field>}
      <button className="secondary-button" disabled={state.busy}>{state.busy ? 'Sending…' : 'Change email'}</button>
      <Status state={state} />
      {devLink && <p className="form-hint">Local development: <a href={devLink}>open the confirmation link</a></p>}
    </form>
  </Section>;
}

function PasswordSection({ user }) {
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [state, run] = useAction();
  const googleOnly = user.google_linked && !user.has_password;
  return <Section title="Password" description={googleOnly ? 'You sign in with Google. You can also add a password to sign in with your email.' : null}>
    <form className="account-form" onSubmit={async (event) => {
      event.preventDefault();
      const result = await run(() => changePassword({ current_password: current, new_password: next }), 'Password updated.');
      if (result) { setCurrent(''); setNext(''); }
    }}>
      {!googleOnly && <Field label="Current password"><input type="password" value={current} onChange={(event) => setCurrent(event.target.value)} autoComplete="current-password" required /></Field>}
      <Field label="New password" hint="At least 8 characters."><input type="password" value={next} onChange={(event) => setNext(event.target.value)} autoComplete="new-password" minLength={8} maxLength={72} required /></Field>
      <button className="secondary-button" disabled={state.busy}>{state.busy ? 'Saving…' : googleOnly ? 'Add password' : 'Change password'}</button>
      <Status state={state} />
    </form>
  </Section>;
}

function DriverSection({ profile, onUpdated }) {
  const [area, setArea] = useState({ home_city: profile.home_city || '', home_lat: profile.home_lat, home_lng: profile.home_lng, service_radius_miles: profile.service_radius_miles || 25 });
  const [query, setQuery] = useState('');
  const [results, setResults] = useState([]);
  const [license, setLicense] = useState({ number: '', state: profile.license_state || '', expires_on: profile.license_expires_on || '' });
  const [areaState, runArea] = useAction();
  const [licenseState, runLicense] = useAction();

  useEffect(() => {
    const text = query.trim();
    if (text.length < 2) { setResults([]); return undefined; }
    const controller = new AbortController();
    const timer = window.setTimeout(() => { geoSearch(text, { limit: 5, autocomplete: true, signal: controller.signal }).then(setResults).catch(() => {}); }, 350);
    return () => { window.clearTimeout(timer); controller.abort(); };
  }, [query]);

  return <Section title="Driving" description="Where you get requests and the license on file.">
    <form className="account-form" onSubmit={async (event) => { event.preventDefault(); const result = await runArea(() => updateDriverSettings(area), 'Work area saved.'); if (result) onUpdated(result.data); }}>
      <Field label="City">
        <div className="onboard-search">
          <input value={query} onChange={(event) => setQuery(event.target.value)} placeholder={area.home_city || 'City or ZIP code'} autoComplete="off" />
          {results.length > 0 && <div className="onboard-results" role="listbox">{results.map((result) => <button type="button" role="option" key={result.place_id} onClick={() => { setArea((current) => ({ ...current, home_city: cityFromAddress(result.address, result.display_name.split(',').slice(0, 2).join(',')), home_lat: Number(result.lat), home_lng: Number(result.lon) })); setQuery(''); setResults([]); }}>{result.display_name}</button>)}</div>}
        </div>
      </Field>
      <p className="form-hint">Current: <strong>{area.home_city}</strong></p>
      <div className="onboard-chips" role="radiogroup" aria-label="Pickup distance">{RADII.map((radius) => <button type="button" role="radio" aria-checked={area.service_radius_miles === radius} key={radius} className={area.service_radius_miles === radius ? 'selected' : ''} onClick={() => setArea((current) => ({ ...current, service_radius_miles: radius }))}>{radius} mi</button>)}</div>
      <button className="secondary-button" disabled={areaState.busy}>{areaState.busy ? 'Saving…' : 'Save work area'}</button>
      <Status state={areaState} />
    </form>
    <form className="account-form" onSubmit={async (event) => { event.preventDefault(); const result = await runLicense(() => updateDriverSettings({ license }), 'License updated.'); if (result) { onUpdated(result.data); setLicense((current) => ({ ...current, number: '' })); } }}>
      <p className="form-hint">License on file: {profile.license_state} ••••{profile.license_last4} · expires {profile.license_expires_on}</p>
      <Field label="New license number" hint="We only keep the last 4 characters."><input value={license.number} onChange={(event) => setLicense({ ...license, number: event.target.value.toUpperCase() })} maxLength={20} autoComplete="off" required /></Field>
      <div className="onboard-grid">
        <Field label="Issuing state"><StateSelect value={license.state} onChange={(state) => setLicense({ ...license, state })} /></Field>
        <Field label="Expiration date"><input type="date" value={license.expires_on} min={new Date().toISOString().slice(0, 10)} onChange={(event) => setLicense({ ...license, expires_on: event.target.value })} required /></Field>
      </div>
      <button className="secondary-button" disabled={licenseState.busy}>{licenseState.busy ? 'Saving…' : 'Update license'}</button>
      <Status state={licenseState} />
    </form>
  </Section>;
}

function DeleteSection({ user, onDeleted }) {
  const [open, setOpen] = useState(false);
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [state, run] = useAction();
  const googleOnly = user.google_linked && !user.has_password;
  return <Section title="Delete account" description="This erases your name, email, phone, photos and driver details and signs you out everywhere. Past trips stay for the other person's records, without your personal data. This cannot be undone.">
    {!open ? <button className="danger-button" onClick={() => setOpen(true)}>Delete my account</button>
      : <form className="account-form" onSubmit={async (event) => { event.preventDefault(); const result = await run(() => deleteAccount(googleOnly ? { confirm } : { password }), 'Account deleted.'); if (result) onDeleted(); }}>
        {googleOnly
          ? <Field label='Type DELETE to confirm'><input value={confirm} onChange={(event) => setConfirm(event.target.value)} autoComplete="off" required /></Field>
          : <Field label="Your password"><input type="password" value={password} onChange={(event) => setPassword(event.target.value)} autoComplete="current-password" required /></Field>}
        <div className="account-actions"><button className="danger-button" disabled={state.busy}>{state.busy ? 'Deleting…' : 'Delete forever'}</button><button type="button" className="secondary-button" onClick={() => setOpen(false)}>Cancel</button></div>
        <Status state={state} />
      </form>}
  </Section>;
}

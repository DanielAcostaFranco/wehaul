import { useState } from 'react';
import { addCard, removeCard, setDefaultCard } from '../services/api.js';
import { BRAND_NAMES, TEST_CARDS, cardBrand, formatCardNumber, formatExpiry, readCardForm } from '../services/cards.js';
import { confirmAction } from './ConfirmHost.jsx';

// Saved demo cards: add, pick the default, remove. Payments are simulated.

export function BrandMark({ brand }) {
  return <span className={`card-brand card-brand-${brand || 'card'}`}>{BRAND_NAMES[brand] || 'Card'}</span>;
}

function CardPreview({ number, expiry, name }) {
  const digits = number.replace(/\D/g, '');
  const brand = cardBrand(digits) || 'card';
  // Typed digits, then dots for the rest, grouped like the real card.
  const slots = (digits + '•'.repeat(19)).slice(0, Math.max(digits.length, brand === 'amex' ? 15 : 16));
  const groups = brand === 'amex' ? [4, 6, 5] : [4, 4, 4, 4, 3];
  const shown = groups.reduce((parts, size) => { const start = parts.join('').length; const part = slots.slice(start, start + size); return part ? [...parts, part] : parts; }, []).join(' ');
  return <div className={`card-preview card-preview-${brand}`} aria-hidden="true">
    <div className="card-preview-top"><span className="card-chip" /><BrandMark brand={brand} /></div>
    <div className="card-preview-number">{shown}</div>
    <div className="card-preview-bottom"><span>{name.trim() || 'NAME ON CARD'}</span><span>{expiry || 'MM/YY'}</span></div>
  </div>;
}

// Used in Account > Payment and from the request form.
export function AddCardForm({ makeDefault = false, onAdded, onCancel }) {
  const [form, setForm] = useState({ number: '', expiry: '', cvc: '', name: '' });
  const [state, setState] = useState({ busy: false, error: '' });
  const brand = cardBrand(form.number.replace(/\D/g, ''));
  const set = (patch) => { setForm((current) => ({ ...current, ...patch })); setState((current) => ({ ...current, error: '' })); };

  function useTestCard(card) {
    const nextYear = String((new Date().getFullYear() + 3) % 100).padStart(2, '0');
    set({ number: card.number, expiry: `12/${nextYear}`, cvc: card.brand === 'amex' ? '1234' : '123' });
  }

  async function submit(event) {
    event.preventDefault();
    const { card, error } = readCardForm(form);
    if (error) { setState({ busy: false, error }); return; }
    setState({ busy: true, error: '' });
    try {
      const result = await addCard({ ...card, make_default: makeDefault });
      setForm({ number: '', expiry: '', cvc: '', name: '' });
      setState({ busy: false, error: '' });
      onAdded?.(result.data, card);
    } catch (failure) {
      setState({ busy: false, error: failure.message });
    }
  }

  return <form className="add-card-form" onSubmit={submit} noValidate>
    <CardPreview number={form.number} expiry={form.expiry} name={form.name} />
    <div className="demo-card-note"><strong>Demo only.</strong> Use a test number — never a real card. Nothing is charged, and WeHaul only keeps the brand and last 4 digits.</div>
    <div className="test-card-chips" role="group" aria-label="Fill in a test card">{TEST_CARDS.map((card) => <button type="button" key={card.brand} onClick={() => useTestCard(card)}><BrandMark brand={card.brand} /> •••• {card.number.slice(-4)}</button>)}</div>
    <label className="card-field">Card number
      <input value={form.number} onChange={(event) => set({ number: formatCardNumber(event.target.value) })} inputMode="numeric" autoComplete="off" placeholder="4242 4242 4242 4242" aria-describedby="card-brand-hint" />
      {brand && <small id="card-brand-hint" className="field-hint">{BRAND_NAMES[brand]}</small>}
    </label>
    <div className="card-field-row">
      <label className="card-field">Expires<input value={form.expiry} onChange={(event) => set({ expiry: formatExpiry(event.target.value) })} inputMode="numeric" autoComplete="off" placeholder="MM/YY" maxLength={5} /></label>
      <label className="card-field">CVC<input value={form.cvc} onChange={(event) => set({ cvc: event.target.value.replace(/\D/g, '').slice(0, brand === 'amex' ? 4 : 3) })} inputMode="numeric" autoComplete="off" placeholder={brand === 'amex' ? '1234' : '123'} type="password" /></label>
    </div>
    <label className="card-field">Name on card<input value={form.name} onChange={(event) => set({ name: event.target.value })} autoComplete="off" maxLength={120} placeholder="As shown on the card" /></label>
    {state.error && <p className="form-message" role="alert">{state.error}</p>}
    <div className="account-actions">
      <button className="primary-button" disabled={state.busy}>{state.busy ? 'Saving…' : 'Save card'}</button>
      {onCancel && <button type="button" className="secondary-button" onClick={onCancel}>Cancel</button>}
    </div>
  </form>;
}

export function SavedCardList({ cards, onChange }) {
  const [busyId, setBusyId] = useState('');
  const [error, setError] = useState('');
  async function run(cardId, action) {
    setBusyId(cardId);
    setError('');
    try { onChange((await action()).data); } catch (failure) { setError(failure.message); } finally { setBusyId(''); }
  }
  if (!cards.length) return <p className="account-description">No cards yet. Trips use the built-in demo card until you add one.</p>;
  return <>
    <ul className="saved-cards">{cards.map((card) => <li key={card.id} className={card.expired ? 'is-expired' : ''}>
      <BrandMark brand={card.brand} />
      <span className="saved-card-copy"><strong>•••• {card.last4}</strong><small>{card.expired ? 'Expired' : 'Expires'} {String(card.exp_month).padStart(2, '0')}/{String(card.exp_year).slice(-2)}{card.holder_name ? ` · ${card.holder_name}` : ''}</small></span>
      <span className="saved-card-actions">{card.is_default ? <span className="default-chip">Default</span> : <button type="button" className="link-button" disabled={busyId === card.id || card.expired} onClick={() => run(card.id, () => setDefaultCard(card.id))}>Make default</button>}
      <button type="button" className="link-button danger-link" disabled={busyId === card.id} onClick={async () => { if (await confirmAction({ title: `Remove ${card.label}?`, confirmLabel: 'Remove card', cancelLabel: 'Keep it', danger: true })) run(card.id, () => removeCard(card.id)); }}>Remove</button></span>
    </li>)}</ul>
    {error && <p className="form-message" role="alert">{error}</p>}
  </>;
}

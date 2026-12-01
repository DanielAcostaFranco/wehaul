import { useEffect, useState } from 'react';
import Icon from './Icon.jsx';
import StatusBadge from './StatusBadge.jsx';
import AddressMap from './AddressMap.jsx';
import { JobFlags } from './DriverRequests.jsx';
import { cancelTrip, getTrip, rateTrip, updateTripStatus } from '../services/api.js';
import { CUSTOMER_CANCELLABLE, DRIVER_ACTIVE_STATUSES, DRIVER_RELEASABLE, PAYMENT_STATUS_LABELS, directionsUrl, driverEarnings, formatAge, formatTime, liveEta, money, paymentLabel, tripPoints, vehicleLabel } from '../services/tripLive.js';

const steps = [
  { key: 'requested', label: 'Request sent', at: 'requested_at' },
  { key: 'accepted', label: 'Driver assigned', at: 'accepted_at' },
  { key: 'en_route', label: 'Driver en route to pickup', at: 'en_route_at' },
  { key: 'picked_up', label: 'Items picked up', at: 'picked_up_at' },
  { key: 'delivered', label: 'Delivered', at: 'delivered_at' },
];

const statusActions = { accepted: ['en_route', 'Start driving to pickup'], en_route: ['picked_up', 'Confirm items picked up'], picked_up: ['delivered', 'Confirm delivery'] };

export default function TripDetailsModal({ trip, user, onClose, onChanged, locationSharing }) {
  const [details, setDetails] = useState(null);
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const [now, setNow] = useState(Date.now());
  const tripId = trip?.id;
  const status = trip?.status;

  // Reload the people/vehicle/rating info whenever the trip moves to a new status.
  useEffect(() => {
    if (!tripId) return undefined;
    let active = true;
    setError('');
    getTrip(tripId).then((result) => { if (active) setDetails(result.data); }).catch((loadError) => { if (active) setError(loadError.message); });
    return () => { active = false; };
  }, [tripId, status, trip?.driver_id]);

  useEffect(() => {
    if (!tripId || !DRIVER_ACTIVE_STATUSES.includes(status)) return undefined;
    const timer = window.setInterval(() => setNow(Date.now()), 5000);
    return () => window.clearInterval(timer);
  }, [tripId, status]);

  useEffect(() => {
    if (!tripId) return undefined;
    const closeOnEscape = (event) => { if (event.key === 'Escape') onClose(); };
    window.addEventListener('keydown', closeOnEscape);
    return () => window.removeEventListener('keydown', closeOnEscape);
  }, [tripId, onClose]);

  if (!trip) return null;
  // Live list data wins for fast-changing fields; details add who/what is involved.
  const current = { ...(details?.trip?.id === trip.id ? details.trip : {}), ...trip };
  const isCustomer = user?.role === 'customer' && current.customer_id === user.id;
  const isAssignedDriver = user?.role === 'driver' && current.driver_id === user.id;
  const cancelled = current.status === 'cancelled';
  const currentStep = steps.findIndex((step) => step.key === current.status);
  const { pickup, dropoff, driver } = tripPoints(current);
  const eta = liveEta(current, now);
  const isLive = DRIVER_ACTIVE_STATUSES.includes(current.status);
  const navigateTo = current.status === 'picked_up' ? dropoff : pickup;

  async function run(label, action) {
    setBusy(label);
    setError('');
    try {
      await action();
      await onChanged?.();
    } catch (actionError) {
      setError(actionError.message);
      await onChanged?.();
    } finally { setBusy(''); }
  }

  function handleCancel() {
    const fee = details?.payment?.cancellation_fee_now ?? (current.status === 'en_route' ? Math.min(10, Number(current.estimated_price) || 10) : 0);
    const message = fee > 0
      ? `Your driver is already on the way. Cancelling now charges a ${money(fee)} cancellation fee (simulated). Cancel anyway?`
      : current.driver_id
        ? 'Cancel this trip? It is still free, and your driver will be notified right away.'
        : 'Cancel this request? No driver has accepted it yet, so there is no charge.';
    if (!window.confirm(message)) return;
    run('cancel', () => cancelTrip(current.id));
  }

  function handleRelease() {
    if (!window.confirm('Release this job? It goes back to the job board so another driver can take it, and the customer is notified.')) return;
    run('release', () => cancelTrip(current.id, 'Driver released the job'));
  }

  return <div className="modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}>
    <section className="trip-modal" role="dialog" aria-modal="true" aria-labelledby="trip-modal-title">
      <div className="modal-heading"><div><span className="eyebrow">TRIP WH-{String(current.id).slice(0, 8).toUpperCase()}</span><h2 id="trip-modal-title">{headline(current, isCustomer)}</h2></div><button className="icon-button" onClick={onClose} aria-label="Close trip details"><Icon name="close" /></button></div>
      <div className="modal-status"><StatusBadge status={current.status} /><span>{new Date(current.requested_at || current.created_at).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' })}</span></div>

      {isLive && eta && <div className={`live-eta ${eta.stale ? 'stale' : ''}`}><span className="live-dot" /><div><strong>{eta.minutes} min to {eta.targetLabel}{eta.estimated ? ' (estimate)' : ''}</strong>{eta.ageSeconds != null && <small>{eta.stale ? `Driver signal lost · last seen ${formatAge(eta.ageSeconds)}` : `Live · updated ${formatAge(eta.ageSeconds)}`}</small>}</div></div>}
      {isLive && isCustomer && !driver && <p className="trip-eta">Waiting for your driver's location…</p>}
      {current.status === 'requested' && isCustomer && <div className="searching-driver"><span className="searching-pulse" /><div><strong>Looking for a driver</strong><small>Drivers with a {vehicleLabel(current.vehicle_type).toLowerCase()} nearby can see your request.</small></div></div>}

      {cancelled ? <div className="cancelled-note">This trip was cancelled{current.cancellation_reason ? `: ${current.cancellation_reason}` : '.'}</div> : <ol className="trip-timeline">{steps.map((step, index) => <li className={index <= currentStep ? 'complete' : ''} key={step.key}><span className="timeline-dot">{index < currentStep ? <Icon name="check" size={13} /> : null}</span><span>{step.label}</span>{index <= currentStep && current[step.at] && <time>{formatTime(current[step.at])}</time>}</li>)}</ol>}

      {details?.driver && (isCustomer || isAssignedDriver) && <div className="trip-party">
        <span className="party-avatar">{initials(details.driver.full_name)}</span>
        <div><strong>{isCustomer ? details.driver.full_name : 'You'}</strong><small>{details.vehicle ? `${[details.vehicle.color, details.vehicle.make_model || vehicleLabel(details.vehicle.type)].filter(Boolean).join(' ')} · ` : ''}{details.driver.rating_count ? `★ ${details.driver.rating_average} (${details.driver.rating_count})` : 'New driver'}</small></div>
        {isCustomer && details.vehicle?.license_plate && <span className="plate-tag" title="License plate">{details.vehicle.license_plate}</span>}
      </div>}
      {isCustomer && isLive && <ContactButtons phone={details?.driver?.phone} name="your driver" />}
      {details?.customer && user?.role === 'driver' && <p className="trip-customer">Customer: <strong>{details.customer.full_name}</strong></p>}
      {isAssignedDriver && isLive && <ContactButtons phone={details?.customer?.phone} name="the customer" />}

      {(current.items_description || details?.photos?.length > 0) && <div className="trip-items">
        <small>What's being moved</small>
        {current.items_description && <p>{current.items_description}</p>}
        <JobFlags trip={current} />
        {details?.photos?.length > 0 && <div className="trip-photos">{details.photos.map((photo) => <a key={photo.path} href={photo.url} target="_blank" rel="noreferrer"><img src={photo.url} alt="Item to move" loading="lazy" /></a>)}</div>}
        {current.driver_notes && <p><small>Notes for the driver:</small><br />{current.driver_notes}</p>}
      </div>}
      <div className="modal-route"><div className="route-stop"><span className="route-stop-dot pickup-dot" /><div><small>Pickup</small><p>{current.pickup_address}</p></div></div><div className="route-stop"><span className="route-stop-dot dropoff-dot" /><div><small>Drop-off</small><p>{current.dropoff_address}</p></div></div></div>
      {pickup && dropoff && <div className="trip-live-tracking"><AddressMap pickup={pickup} dropoff={dropoff} driver={isLive ? driver : null} followDriver={isLive} /></div>}

      {isAssignedDriver && isLive && <div className="driver-live-panel">
        <div className={`sharing-status sharing-${locationSharing?.status || 'off'}`}><span className="live-dot" /><small>{locationSharing?.tripId === current.id ? locationSharing.message : 'Location sharing starts automatically for your active job.'}</small></div>
        {navigateTo && <a className="secondary-button navigate-button" href={directionsUrl(navigateTo)} target="_blank" rel="noreferrer">Navigate to {current.status === 'picked_up' ? 'drop-off' : 'pickup'}</a>}
      </div>}

      <div className="trip-facts"><div><small>Vehicle</small><strong>{vehicleLabel(current.vehicle_type)}</strong></div><div><small>Distance</small><strong>{Number(current.distance_miles || 0).toFixed(1)} mi</strong></div><div><small>{current.status === 'delivered' ? 'Total' : 'Upfront price'}</small><strong>{money(current.estimated_price ?? current.total_price)}</strong></div>{isAssignedDriver || (user?.role === 'driver' && current.status === 'requested') ? <div><small>{current.payment_status === 'paid' ? 'You earned' : 'You earn'}</small><strong>{money(driverEarnings(current.payment_status === 'paid' ? current.total_price : current.estimated_price))}</strong></div> : <div><small>Payment</small><strong>{paymentLabel(current.payment_method)}</strong></div>}</div>

      <PaymentSummary trip={current} isCustomer={isCustomer} />

      {isCustomer && current.status === 'delivered' && details && (details.rating ? <p className="rating-done">You rated this trip {'★'.repeat(details.rating.score)}{details.rating.comment ? ` · “${details.rating.comment}”` : ''}</p> : <RatingForm onSubmit={(score, comment) => run('rate', () => rateTrip(current.id, score, comment).then(() => getTrip(current.id).then((result) => setDetails(result.data))))} busy={busy === 'rate'} />)}

      {error && <p className="modal-error" role="alert">{error}</p>}
      {isAssignedDriver && statusActions[current.status] && <button className="primary-button status-action-button" disabled={Boolean(busy)} onClick={() => run('status', () => updateTripStatus(current.id, statusActions[current.status][0]))}>{busy === 'status' ? 'Updating…' : statusActions[current.status][1]}</button>}
      {isCustomer && CUSTOMER_CANCELLABLE.includes(current.status) && <button className="cancel-trip-button" disabled={Boolean(busy)} onClick={handleCancel}>{busy === 'cancel' ? 'Cancelling…' : current.driver_id ? 'Cancel trip' : 'Cancel request'}</button>}
      {isAssignedDriver && DRIVER_RELEASABLE.includes(current.status) && <button className="cancel-trip-button" disabled={Boolean(busy)} onClick={handleRelease}>{busy === 'release' ? 'Releasing…' : 'I can’t do this job'}</button>}
      {isCustomer && current.status === 'picked_up' && <p className="trip-note">Your items are on board, so this trip can no longer be cancelled.</p>}
      <button className="secondary-button modal-close" onClick={onClose}>Close</button>
    </section>
  </div>;
}

// Call or text the other person while a trip is in progress (numbers are verified by SMS).
function ContactButtons({ phone, name }) {
  if (!phone) return null;
  const pretty = `(${phone.slice(0, 3)}) ${phone.slice(3, 6)}-${phone.slice(6)}`;
  return <div className="contact-buttons" aria-label={`Contact ${name}`}>
    <a className="secondary-button" href={`tel:+1${phone}`}>Call {pretty}</a>
    <a className="secondary-button" href={`sms:+1${phone}`}>Text</a>
  </div>;
}

// Simulated receipt: what was (or will be) charged, how, and the reference.
function PaymentSummary({ trip, isCustomer }) {
  const paid = trip.payment_status === 'paid';
  const isFee = paid && trip.status === 'cancelled';
  let title;
  let detail;
  if (paid) {
    title = isFee ? `Cancellation fee ${money(trip.total_price)}` : `${isCustomer ? 'Charged' : 'Customer paid'} ${money(trip.total_price)}`;
    detail = `${paymentLabel(trip.payment_method)} · ${trip.paid_at ? new Date(trip.paid_at).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' }) : ''}`;
  } else if (trip.status === 'cancelled') {
    title = 'No charge';
    detail = 'This trip was cancelled before any fee applied.';
  } else {
    title = trip.payment_method === 'cash_demo' ? `Pay ${money(trip.estimated_price)} in cash on delivery` : `${money(trip.estimated_price)} will be charged on delivery`;
    detail = `${paymentLabel(trip.payment_method)} · ${PAYMENT_STATUS_LABELS[trip.payment_status] || 'Not charged yet'}`;
  }
  return <div className={`payment-summary ${paid ? 'paid' : ''}`}>
    <div><strong>{title}</strong><small>{detail}</small>{paid && trip.payment_reference && <small className="payment-ref">Receipt {trip.payment_reference}</small>}</div>
    <span className="sim-tag">Simulated</span>
  </div>;
}

function RatingForm({ onSubmit, busy }) {
  const [score, setScore] = useState(0);
  const [comment, setComment] = useState('');
  return <form className="rating-form" onSubmit={(event) => { event.preventDefault(); if (score) onSubmit(score, comment); }}>
    <strong>How was your driver?</strong>
    <div className="rating-stars" role="radiogroup" aria-label="Rating">{[1, 2, 3, 4, 5].map((value) => <button type="button" role="radio" aria-checked={score === value} aria-label={`${value} star${value > 1 ? 's' : ''}`} key={value} className={value <= score ? 'on' : ''} onClick={() => setScore(value)}>★</button>)}</div>
    <textarea value={comment} onChange={(event) => setComment(event.target.value)} maxLength={500} rows={2} placeholder="Add a comment (optional)" />
    <button className="primary-button" disabled={!score || busy}>{busy ? 'Sending…' : 'Submit rating'}</button>
  </form>;
}

function headline(trip, isCustomer) {
  const titles = isCustomer
    ? { requested: 'Finding your driver', accepted: 'Driver assigned', en_route: 'Driver on the way', picked_up: 'On the way to drop-off', delivered: 'Delivered', cancelled: 'Trip cancelled' }
    : { requested: 'Open job', accepted: 'Head to pickup', en_route: 'Driving to pickup', picked_up: 'Deliver the items', delivered: 'Job complete', cancelled: 'Job cancelled' };
  return titles[trip.status] || 'Your haul';
}

function initials(name = '') {
  return name.split(/\s+/).filter(Boolean).slice(0, 2).map((part) => part[0].toUpperCase()).join('') || 'D';
}

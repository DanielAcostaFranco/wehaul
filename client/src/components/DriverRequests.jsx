import { useState } from 'react';
import { acceptTrip } from '../services/api.js';
import Icon from './Icon.jsx';
import { driverEarnings, money, shortAddress, vehicleLabel } from '../services/tripLive.js';

export default function DriverRequests({ trips, vehicles, onAccepted, onNavigate, showTitle = true }) {
  const activeVehicles = vehicles.filter((vehicle) => vehicle.is_active);
  const [vehicleByTrip, setVehicleByTrip] = useState({});
  const [acceptingTrip, setAcceptingTrip] = useState('');
  const [message, setMessage] = useState('');

  async function handleAccept(trip) {
    const compatibleVehicles = activeVehicles.filter((vehicle) => vehicle.type === trip.vehicle_type);
    const vehicleId = vehicleByTrip[trip.id] || compatibleVehicles[0]?.id;
    if (!vehicleId) { setMessage('Add an active vehicle of the requested type before accepting this job.'); return; }
    setAcceptingTrip(trip.id);
    setMessage('');
    try {
      await acceptTrip(trip.id, vehicleId);
      setMessage('');
      onAccepted();
    } catch (error) {
      setMessage(error.code === 'TRIP_TAKEN' ? 'Another driver accepted that job first.' : error.message);
      if (error.code === 'TRIP_TAKEN') onAccepted();
    }
    finally { setAcceptingTrip(''); }
  }

  return <section className="driver-requests">
    {showTitle && <div className="section-heading"><div><span className="eyebrow">THE JOB BOARD</span><h2>Available requests</h2></div>{trips.length > 0 && <span className="section-count">{trips.length} open</span>}</div>}
    {trips.length === 0 && <div className="empty-state-card"><span className="empty-icon"><Icon name="route" size={22} /></span><strong>No open requests yet</strong><p>New customer jobs will show up here. Check back soon.</p></div>}
    <div className="app-grid">{trips.map((trip) => {
      const compatibleVehicles = activeVehicles.filter((vehicle) => vehicle.type === trip.vehicle_type);
      const selectedVehicleId = vehicleByTrip[trip.id] || compatibleVehicles[0]?.id || '';
      return <article className="job-card" key={trip.id}>
        <div className="job-card-heading"><span className="job-vehicle-tag"><Icon name="truck" size={16} />{vehicleLabel(trip.vehicle_type)}</span><strong>{money(trip.total_price ?? trip.estimated_price)}</strong></div>
        <div className="job-route"><div className="trip-route-marker"><span className="pickup-dot" /><i /><span className="dropoff-dot" /></div><div className="trip-route-addresses"><p title={trip.pickup_address}>{shortAddress(trip.pickup_address)}</p><p title={trip.dropoff_address}>{shortAddress(trip.dropoff_address)}</p></div></div>
        {trip.items_description && <p className="job-items">{trip.items_description}</p>}
        <JobFlags trip={trip} />
        <div className="job-meta"><span>{Number(trip.distance_miles || 0).toFixed(1)} miles</span><span>About {trip.estimated_duration_minutes || '—'} min</span><span className="job-earn">You earn {money(driverEarnings(trip.estimated_price ?? trip.total_price))}</span></div>
        {compatibleVehicles.length > 0 ? <label className="vehicle-select">Use vehicle<select value={selectedVehicleId} onChange={(event) => setVehicleByTrip((current) => ({ ...current, [trip.id]: event.target.value }))}>{compatibleVehicles.map((vehicle) => <option key={vehicle.id} value={vehicle.id}>{vehicle.make_model || vehicle.type.replaceAll('_', ' ')}</option>)}</select></label> : <button type="button" className="no-vehicle-note" onClick={() => onNavigate?.('fleet')}>Needs a {vehicleLabel(trip.vehicle_type).toLowerCase()} · Add one in My fleet</button>}
        <button className="accept-button" onClick={() => handleAccept(trip)} disabled={!compatibleVehicles.length || acceptingTrip === trip.id}>{acceptingTrip === trip.id ? 'Accepting…' : 'Accept request'}</button>
      </article>;
    })}</div>
    {message && <p className="modal-error" role="alert">{message}</p>}
  </section>;
}

// Quick facts a driver needs before accepting: stairs, help, photos.
export function JobFlags({ trip }) {
  const flags = [];
  if (trip.pickup_stairs > 0) flags.push(`Pickup: ${trip.pickup_stairs} ${trip.pickup_stairs === 1 ? 'flight' : 'flights'}${trip.pickup_elevator ? ' (elevator)' : ''}`);
  if (trip.dropoff_stairs > 0) flags.push(`Drop-off: ${trip.dropoff_stairs} ${trip.dropoff_stairs === 1 ? 'flight' : 'flights'}${trip.dropoff_elevator ? ' (elevator)' : ''}`);
  if (trip.needs_help) flags.push('Help loading');
  if (trip.photo_paths?.length) flags.push(`${trip.photo_paths.length} ${trip.photo_paths.length === 1 ? 'photo' : 'photos'}`);
  if (!flags.length) return null;
  return <div className="job-flags">{flags.map((flag) => <span key={flag}>{flag}</span>)}</div>;
}

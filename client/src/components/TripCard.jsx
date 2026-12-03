import StatusBadge from './StatusBadge.jsx';
import Icon from './Icon.jsx';
import { driverEarnings, money, shortAddress, vehicleLabel } from '../services/tripLive.js';

// What the card should show as the amount: the charge if one happened,
// "No charge" for a free cancellation, otherwise the upfront price.
// Drivers see what they earn instead of what the customer pays.
function amountLabel(trip, driverView) {
  if (driverView && trip.status !== 'cancelled') return money(driverEarnings(trip.payment_status === 'paid' ? trip.total_price : trip.estimated_price ?? trip.total_price));
  if (trip.payment_status === 'paid') return money(trip.total_price);
  if (trip.status === 'cancelled') return 'No charge';
  return money(trip.estimated_price ?? trip.total_price);
}

export default function TripCard({ trip, onView, driverView = false }) {
  const requestedAt = trip.requested_at || trip.created_at;
  return (
    <article className="trip-card is-tappable" role="button" tabIndex={0} aria-label={`${vehicleLabel(trip.vehicle_type)} trip, ${trip.status.replace('_', ' ')}. Open details`} onClick={() => onView?.(trip)} onKeyDown={(event) => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); onView?.(trip); } }}>
      <div className="trip-card-top"><div className="trip-type"><span className="trip-type-icon"><Icon name="truck" size={18} /></span><div><strong>{vehicleLabel(trip.vehicle_type)}</strong><small>{new Date(requestedAt).toLocaleDateString([], { month: 'short', day: 'numeric', year: 'numeric' })}</small></div></div><StatusBadge status={trip.status} /></div>
      <div className="trip-route-line"><div className="trip-route-marker"><span className="pickup-dot" /><i /><span className="dropoff-dot" /></div><div className="trip-route-addresses"><p title={trip.pickup_address}>{shortAddress(trip.pickup_address)}</p><p title={trip.dropoff_address}>{shortAddress(trip.dropoff_address)}</p></div></div>
      <div className="trip-card-bottom"><div className="trip-card-metrics"><span>{Number(trip.distance_miles || 0).toFixed(1)} mi</span><strong>{amountLabel(trip, driverView)}</strong></div><span className="text-button" aria-hidden="true">Details <Icon name="chevron" size={16} /></span></div>
    </article>
  );
}

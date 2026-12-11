import Icon from './Icon.jsx';

export default function VehicleCard({ vehicle }) {
  return (
    <article className="vehicle-card">
      <div className="vehicle-card-top"><span className="vehicle-icon"><Icon name="truck" size={21} /></span><span className={`vehicle-status ${vehicle.is_active ? 'available' : 'inactive'}`}><i />{vehicle.is_active ? 'Available' : 'Inactive'}</span></div>
      <span className="eyebrow">{vehicle.type.replaceAll('_', ' ')}</span>
      <h3>{vehicle.make_model || 'Vehicle model not provided'}</h3>
      {(vehicle.color || vehicle.license_plate) && <p className="vehicle-details">{[vehicle.color, [vehicle.license_plate, vehicle.plate_state].filter(Boolean).join(' ')].filter(Boolean).join(' · ')}</p>}
      <p>{vehicle.description || 'Ready for customer jobs that need this vehicle type.'}</p>
    </article>
  );
}

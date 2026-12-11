import { useState } from 'react';
import Icon from './Icon.jsx';
import Sheet from './Sheet.jsx';
import VehicleCard from './VehicleCard.jsx';
import { StateSelect } from './DriverOnboarding.jsx';
import { confirmAction } from './ConfirmHost.jsx';
import { addVehicle, deleteVehicle, editVehicle, setVehicleActive } from '../services/api.js';
import { haptic } from '../services/native.js';
import { VEHICLE_LABELS } from '../services/tripLive.js';

// My fleet: a driver adds, edits, turns on/off and deletes their vehicles.
export default function FleetPage({ vehicles, onVehiclesChanged }) {
  const activeVehicles = vehicles.filter((vehicle) => vehicle.is_active);
  const [adding, setAdding] = useState(vehicles.length === 0);
  const [editing, setEditing] = useState(null);
  const [busy, setBusy] = useState('');
  const [message, setMessage] = useState('');

  const replace = (saved) => onVehiclesChanged(vehicles.map((item) => item.id === saved.id ? saved : item));

  async function run(vehicle, action) {
    setBusy(vehicle.id);
    setMessage('');
    try { await action(); } catch (error) { setMessage(error.message); } finally { setBusy(''); }
  }

  function toggle(vehicle) {
    haptic(8);
    run(vehicle, async () => replace((await setVehicleActive(vehicle.id, !vehicle.is_active)).data));
  }

  async function remove(vehicle) {
    const confirmed = await confirmAction({
      title: `Delete ${vehicle.make_model || 'this vehicle'}?`,
      message: `This can't be undone. Your past trips stay, but they will no longer show this vehicle.${vehicles.length === 1 ? ' You will need to add another one to accept jobs.' : ''}`,
      confirmLabel: 'Delete vehicle', cancelLabel: 'Keep it', danger: true,
    });
    if (!confirmed) return;
    run(vehicle, async () => {
      await deleteVehicle(vehicle.id);
      const left = vehicles.filter((item) => item.id !== vehicle.id);
      onVehiclesChanged(left);
      if (!left.length) setAdding(true);
    });
  }

  return <section className="content-section fleet-section">
    <div className="fleet-summary"><div><span className="eyebrow">YOUR DRIVER PROFILE</span><h2>Vehicles you can use</h2><p>You see and accept jobs that match an active vehicle.</p></div><strong>{activeVehicles.length} <small>active</small></strong></div>
    {message && <p className="modal-error" role="alert">{message}</p>}
    {vehicles.length ? <div className="vehicle-grid">{vehicles.map((vehicle) => <div className="vehicle-card-wrap" key={vehicle.id}>
      <VehicleCard vehicle={vehicle} />
      <button className="vehicle-switch" role="switch" aria-checked={vehicle.is_active} disabled={busy === vehicle.id} onClick={() => toggle(vehicle)}><span>{busy === vehicle.id ? 'Saving…' : vehicle.is_active ? 'Available for jobs' : 'Not taking jobs'}</span><i aria-hidden="true" /></button>
      <div className="vehicle-card-actions">
        <button type="button" disabled={busy === vehicle.id} aria-label={`Edit ${vehicle.make_model || 'vehicle'}`} onClick={() => { setMessage(''); setEditing(vehicle); }}>Edit</button>
        <button type="button" className="danger-link" disabled={busy === vehicle.id} aria-label={`Delete ${vehicle.make_model || 'vehicle'}`} onClick={() => remove(vehicle)}>Delete</button>
      </div>
    </div>)}</div>
      : <div className="empty-state-card"><span className="empty-icon"><Icon name="truck" size={22} /></span><strong>Add your first vehicle</strong><p>You need at least one active vehicle to accept jobs.</p></div>}
    {adding
      ? <VehicleForm submitLabel="Add vehicle" onCancel={vehicles.length > 0 ? () => setAdding(false) : null}
        onSave={async (draft) => { const { data } = await addVehicle(draft); onVehiclesChanged([data, ...vehicles]); setAdding(false); }} />
      : <button className="secondary-button add-vehicle-button" onClick={() => setAdding(true)}><Icon name="plus" size={17} /> Add a vehicle</button>}
    <Sheet open={Boolean(editing)} onClose={() => setEditing(null)} labelledBy="edit-vehicle-title" className="edit-vehicle-sheet" historyKey="edit-vehicle">
      {editing && <>
        <h2 id="edit-vehicle-title">Edit vehicle</h2>
        <VehicleForm key={editing.id} vehicle={editing} submitLabel="Save changes" onCancel={() => setEditing(null)}
          onSave={async (draft) => { const { data } = await editVehicle(editing.id, draft); replace(data); setEditing(null); }} />
      </>}
    </Sheet>
  </section>;
}

function VehicleForm({ vehicle, submitLabel, onSave, onCancel }) {
  const [draft, setDraft] = useState({
    type: vehicle?.type || 'standard_pickup', make_model: vehicle?.make_model || '', color: vehicle?.color || '',
    license_plate: vehicle?.license_plate || '', plate_state: vehicle?.plate_state || '', description: vehicle?.description || '',
  });
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState('');
  const set = (patch) => setDraft((current) => ({ ...current, ...patch }));

  async function submit(event) {
    event.preventDefault();
    setSaving(true);
    setMessage('');
    try { await onSave(draft); } catch (error) { setMessage(error.message); setSaving(false); }
  }

  return <form className="vehicle-form" onSubmit={submit}>
    <label>Vehicle type<select value={draft.type} onChange={(event) => set({ type: event.target.value })}>{Object.entries(VEHICLE_LABELS).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
    <label>Year, make, and model<input value={draft.make_model} onChange={(event) => set({ make_model: event.target.value })} placeholder="2019 Ford F-150" maxLength={120} required /></label>
    <label>Color<input value={draft.color} onChange={(event) => set({ color: event.target.value })} placeholder="White" maxLength={40} /></label>
    <label>License plate<input value={draft.license_plate} onChange={(event) => set({ license_plate: event.target.value.toUpperCase() })} placeholder="ABC 1234" maxLength={12} autoCapitalize="characters" autoComplete="off" /></label>
    <label>Plate state<StateSelect value={draft.plate_state} onChange={(value) => set({ plate_state: value })} /></label>
    <label>Notes (optional)<input value={draft.description} onChange={(event) => set({ description: event.target.value })} placeholder="8 ft bed, tie-down straps" maxLength={300} /></label>
    {message && <p className="modal-error" role="alert">{message}</p>}
    <div className="vehicle-form-actions"><button className="primary-button" disabled={saving}>{saving ? 'Saving…' : submitLabel}</button>{onCancel && <button type="button" className="secondary-button" onClick={onCancel}>Cancel</button>}</div>
  </form>;
}

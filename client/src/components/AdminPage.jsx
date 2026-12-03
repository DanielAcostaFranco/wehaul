import { useCallback, useEffect, useState } from 'react';
import { adminCancelTrip, adminSetUserActive, getAdminStats, getAdminTrips, getAdminUsers } from '../services/api.js';
import StatusBadge from './StatusBadge.jsx';
import { confirmAction } from './ConfirmHost.jsx';
import { money } from '../services/tripLive.js';

// Support tools for WeHaul staff: numbers at a glance, people, trips.
export default function AdminPage() {
  const [tab, setTab] = useState('users');
  return <div className="admin-page">
    <StatsRow />
    <div className="filter-tabs" role="tablist">{[['users', 'People'], ['trips', 'Trips']].map(([id, label]) => <button key={id} role="tab" aria-selected={tab === id} className={tab === id ? 'active' : ''} onClick={() => setTab(id)}>{label}</button>)}</div>
    {tab === 'users' ? <UsersPanel /> : <TripsPanel />}
  </div>;
}

function StatsRow() {
  const [stats, setStats] = useState(null);
  useEffect(() => { getAdminStats().then((result) => setStats(result.data)).catch(() => setStats(null)); }, []);
  if (!stats) return null;
  const tiles = [['Customers', stats.customers], ['Drivers', stats.drivers], ['Online now', stats.online_drivers], ['Active trips', stats.active_trips], ['Trips (7 days)', stats.trips_last_7_days], ['Delivered (7 days)', stats.delivered_last_7_days]];
  return <div className="admin-stats">{tiles.map(([label, value]) => <div key={label}><strong>{value}</strong><span>{label}</span></div>)}</div>;
}

function useList(load, deps) {
  const [rows, setRows] = useState([]);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const refresh = useCallback(async () => {
    setLoading(true);
    try { setRows((await load()).data || []); setError(''); } catch (err) { setError(err.message); } finally { setLoading(false); }
  }, deps); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { const timer = window.setTimeout(refresh, 250); return () => window.clearTimeout(timer); }, [refresh]);
  return { rows, setRows, error, loading, refresh };
}

function UsersPanel() {
  const [q, setQ] = useState('');
  const [role, setRole] = useState('');
  const [status, setStatus] = useState('');
  const [message, setMessage] = useState('');
  const { rows, setRows, error, loading } = useList(() => getAdminUsers({ q, role, status }), [q, role, status]);

  async function toggle(person) {
    const suspend = person.is_active;
    if (suspend && !(await confirmAction({ title: `Suspend ${person.full_name}?`, message: "They are signed out right away and can't use WeHaul until you restore the account.", confirmLabel: 'Suspend', danger: true }))) return;
    setMessage('');
    try {
      const { data } = await adminSetUserActive(person.id, !suspend);
      setRows((current) => current.map((row) => row.id === data.id ? { ...row, ...data } : row));
    } catch (err) { setMessage(err.message); }
  }

  return <section className="admin-panel">
    <div className="admin-filters">
      <input value={q} onChange={(event) => setQ(event.target.value)} placeholder="Search name, email or phone" aria-label="Search people" />
      <select value={role} onChange={(event) => setRole(event.target.value)} aria-label="Role"><option value="">All roles</option><option value="customer">Customers</option><option value="driver">Drivers</option></select>
      <select value={status} onChange={(event) => setStatus(event.target.value)} aria-label="Status"><option value="">Any status</option><option value="active">Active</option><option value="suspended">Suspended</option></select>
    </div>
    {(error || message) && <p className="form-message" role="alert">{error || message}</p>}
    {loading && !rows.length ? <p className="form-hint">Loading…</p> : <div className="admin-list">{rows.map((person) => <article key={person.id} className={`admin-row ${person.is_active ? '' : 'is-suspended'}`}>
      <div>
        <strong>{person.full_name}{person.is_admin && <span className="admin-tag">Admin</span>}</strong>
        <small>{person.email} · {person.role}{person.phone ? ` · ${person.phone}${person.phone_verified_at ? ' ✓' : ''}` : ''}{person.google_linked ? ' · Google' : ''}</small>
        <small>Joined {new Date(person.created_at).toLocaleDateString()}{person.is_active ? '' : ' · Suspended'}</small>
      </div>
      {!person.is_admin && <button className={person.is_active ? 'danger-button' : 'secondary-button'} onClick={() => toggle(person)}>{person.is_active ? 'Suspend' : 'Restore'}</button>}
    </article>)}{!rows.length && <p className="form-hint">No people match.</p>}</div>}
  </section>;
}

function TripsPanel() {
  const [status, setStatus] = useState('active');
  const [q, setQ] = useState('');
  const [message, setMessage] = useState('');
  const { rows, setRows, error, loading } = useList(() => getAdminTrips({ status, q }), [status, q]);

  async function cancel(trip) {
    const reason = window.prompt('Cancel this trip for both people? No fee is charged. Reason (optional):', '');
    if (reason === null) return;
    setMessage('');
    try {
      const { data } = await adminCancelTrip(trip.id, reason);
      setRows((current) => current.map((row) => row.id === data.id ? { ...row, ...data } : row));
    } catch (err) { setMessage(err.message); }
  }

  return <section className="admin-panel">
    <div className="admin-filters">
      <select value={status} onChange={(event) => setStatus(event.target.value)} aria-label="Trip status">
        <option value="active">In progress</option><option value="">All</option><option value="requested">Requested</option><option value="delivered">Delivered</option><option value="cancelled">Cancelled</option>
      </select>
      <input value={q} onChange={(event) => setQ(event.target.value)} placeholder="Search address" aria-label="Search trips" />
    </div>
    {(error || message) && <p className="form-message" role="alert">{error || message}</p>}
    {loading && !rows.length ? <p className="form-hint">Loading…</p> : <div className="admin-list">{rows.map((trip) => <article key={trip.id} className="admin-row">
      <div>
        <strong><StatusBadge status={trip.status} /> {money(trip.estimated_price)} · WH-{trip.id.slice(0, 8).toUpperCase()}</strong>
        <small>{trip.pickup_address.split(',').slice(0, 2).join(',')} → {trip.dropoff_address.split(',').slice(0, 2).join(',')}</small>
        <small>Customer: {trip.customer?.full_name || '—'}{trip.driver ? ` · Driver: ${trip.driver.full_name}` : ''} · {new Date(trip.created_at).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' })}</small>
        {trip.cancellation_reason && <small>{trip.cancellation_reason}</small>}
      </div>
      {['requested', 'accepted', 'en_route'].includes(trip.status) && <button className="danger-button" onClick={() => cancel(trip)}>Cancel</button>}
    </article>)}{!rows.length && <p className="form-hint">No trips match.</p>}</div>}
  </section>;
}

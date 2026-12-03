import { useCallback, useEffect, useRef, useState } from 'react';
import HomePage from './pages/HomePage.jsx';
import DriverOnboarding from './components/DriverOnboarding.jsx';
import ConfirmHost from './components/ConfirmHost.jsx';
import { haptic, useOnlineStatus } from './services/native.js';
import { EmailChangeScreen, ResetPasswordScreen, VerifyEmailScreen, readAccountLink } from './components/AccountLinks.jsx';
import { getAvailableTrips, getDriverProfile, getMe, getTrips, setDriverOnline, subscribeToEvents, updateDriverLocation } from './services/api.js';
import { DRIVER_ACTIVE_STATUSES, tripChangeMessage, withinServiceArea } from './services/tripLive.js';

const LOCATION_SEND_INTERVAL_MS = 4000;

function upsert(list, trip) {
  const index = list.findIndex((item) => item.id === trip.id);
  if (index === -1) return [trip, ...list];
  const next = [...list];
  next[index] = { ...list[index], ...trip };
  return next;
}

export default function App() {
  const [trips, setTrips] = useState([]);
  const [vehicles, setVehicles] = useState([]);
  const [availableTrips, setAvailableTrips] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [connection, setConnection] = useState('connecting');
  const [toasts, setToasts] = useState([]);
  const [user, setUser] = useState(() => {
    const savedUser = localStorage.getItem('wehaul_user') || sessionStorage.getItem('wehaul_user');
    try { return savedUser ? JSON.parse(savedUser) : null; } catch { return null; }
  });
  const [initialRequest, setInitialRequest] = useState(null);
  const [accountLink, setAccountLink] = useState(readAccountLink);
  const [driverProfile, setDriverProfile] = useState(null);
  const driverProfileRef = useRef(driverProfile);
  driverProfileRef.current = driverProfile;
  const userRef = useRef(user);
  userRef.current = user;
  const availableRef = useRef(availableTrips);
  availableRef.current = availableTrips;

  const loadData = useCallback(async ({ quiet = false } = {}) => {
    const currentUser = userRef.current;
    if (!currentUser) { setLoading(false); return; }
    try {
      if (!quiet) setLoading(true);
      setError('');
      if (currentUser.role === 'driver') {
        // Drivers finish onboarding before anything else loads.
        const { data: profile } = await getDriverProfile();
        setDriverProfile(profile);
        setVehicles(profile.vehicles || []);
        if (!profile.onboarding_complete) return;
        const [tripResponse, availableResponse] = await Promise.all([getTrips(), getAvailableTrips()]);
        setTrips(tripResponse.data || []);
        setAvailableTrips(availableResponse.data || []);
        return;
      }
      const tripResponse = await getTrips();
      setTrips(tripResponse.data || []);
    } catch (err) {
      if (err.status === 401) { logout(); return; }
      setError(err.message || 'Could not connect to the API.');
    } finally {
      setLoading(false);
    }
  }, []);

  // Reload only when a different person signs in, not when their profile is edited
  // (editing the profile must not wipe a form that is being filled in).
  const userKey = user ? `${user.id}:${user.role}` : '';
  useEffect(() => { loadData(); }, [userKey, loadData]);

  // Refresh the saved profile (e.g. email confirmed in another tab) once per sign-in.
  useEffect(() => {
    if (!user?.id) return;
    getMe().then(({ user: fresh }) => updateUser(fresh)).catch(() => {});
  }, [user?.id]);

  const notify = useCallback((toast) => {
    const id = `${Date.now()}-${Math.random()}`;
    setToasts((current) => [...current.slice(-2), { ...toast, id }]);
    haptic(toast.tone === 'warning' ? [20, 60, 20] : 15);
    window.setTimeout(() => setToasts((current) => current.filter((item) => item.id !== id)), 7000);
  }, []);

  // Live updates: trips change on screen as soon as the API records them.
  useEffect(() => {
    if (!userKey) return undefined;
    let firstConnect = true;
    const stop = subscribeToEvents({
      onConnect: () => {
        setConnection('live');
        if (!firstConnect) loadData({ quiet: true }); // catch up on anything missed while offline
        firstConnect = false;
      },
      onDisconnect: (reason) => {
        if (reason === 'unauthorized') { logout(); return; }
        setConnection('reconnecting');
      },
      onEvent: (event, payload) => {
        const me = userRef.current;
        if (!me) return;
        if (event === 'trip.updated') {
          const { trip, reason } = payload;
          if (me.role === 'customer') {
            setTrips((current) => upsert(current, trip));
          } else {
            setTrips((current) => trip.driver_id === me.id ? upsert(current, trip) : current.filter((item) => item.id !== trip.id));
          }
          const message = tripChangeMessage(trip, reason, me.role);
          if (message) notify(message);
        } else if (event === 'trip.location') {
          setTrips((current) => current.map((trip) => trip.id === payload.trip_id ? { ...trip, ...payload, id: trip.id } : trip));
        } else if (event === 'job.available' && me.role === 'driver') {
          const profile = driverProfileRef.current;
          if (!profile?.is_online || !withinServiceArea(payload.trip, profile)) return;
          if (!availableRef.current.some((trip) => trip.id === payload.trip.id)) notify({ tone: 'info', title: 'New job request', body: `${payload.trip.pickup_address.split(',')[0]} → ${payload.trip.dropoff_address.split(',')[0]}` });
          setAvailableTrips((current) => upsert(current, payload.trip).sort((a, b) => new Date(a.created_at) - new Date(b.created_at)));
        } else if (event === 'job.removed' && me.role === 'driver') {
          setAvailableTrips((current) => current.filter((trip) => trip.id !== payload.trip_id));
        } else if (event === 'trip.rated' && me.role === 'driver') {
          notify({ tone: 'success', title: `You received ${payload.score} ${payload.score === 1 ? 'star' : 'stars'}`, body: 'Thanks for a smooth delivery.' });
        }
      },
    });
    return () => { stop(); setConnection('connecting'); };
  }, [userKey, loadData, notify]);

  const locationSharing = useDriverLocationSharing(user, trips);
  const online = useOnlineStatus();

  function logout() {
    localStorage.removeItem('wehaul_token');
    localStorage.removeItem('wehaul_user');
    sessionStorage.removeItem('wehaul_token');
    sessionStorage.removeItem('wehaul_user');
    setUser(null);
    setTrips([]);
    setVehicles([]);
    setAvailableTrips([]);
    setInitialRequest(null);
    setDriverProfile(null);
    try { sessionStorage.removeItem('wehaul_driver_onboarding'); } catch { /* storage unavailable */ }
  }

  // Online/offline, like the big Go button in a ride-hailing driver app.
  const toggleOnline = useCallback(async (online) => {
    const { data } = await setDriverOnline(online);
    setDriverProfile((current) => ({ ...current, ...data }));
    if (!online) setAvailableTrips([]);
    else loadData({ quiet: true });
    return data;
  }, [loadData]);

  async function finishOnboarding(result, { goOnline }) {
    setDriverProfile((current) => ({ ...current, ...result.profile }));
    if (goOnline) {
      try { await toggleOnline(true); } catch (err) { notify({ tone: 'warning', title: 'Could not go online', body: err.message }); }
    }
    loadData();
  }

  // Keep the saved copy of the user in sync with the latest profile.
  function updateUser(patch) {
    setUser((current) => {
      if (!current) return current;
      const next = { ...current, ...patch };
      for (const storage of [localStorage, sessionStorage]) if (storage.getItem('wehaul_user')) storage.setItem('wehaul_user', JSON.stringify(next));
      return next;
    });
  }

  function authenticate(nextUser, requestDraft = null) {
    setInitialRequest(requestDraft);
    setUser(nextUser);
  }

  if (accountLink?.type === 'reset') return <ResetPasswordScreen token={accountLink.token} onSignedIn={(nextUser) => { setAccountLink(null); authenticate(nextUser); }} onCancel={() => setAccountLink(null)} />;
  if (accountLink?.type === 'email-change') return <EmailChangeScreen token={accountLink.token} onDone={(result) => { setAccountLink(null); if (result) authenticate(result.user); }} />;
  if (accountLink?.type === 'verify') return <VerifyEmailScreen token={accountLink.token} onVerified={(data) => { if (user?.id === data.id) updateUser({ email_verified_at: data.email_verified_at }); }} onContinue={() => setAccountLink(null)} />;
  if (user?.role === 'driver' && !driverProfile && loading) return <div className="app-loading" role="status"><span className="spinner" />Loading your account…</div>;
  if (user?.role === 'driver' && driverProfile && !driverProfile.onboarding_complete) return <DriverOnboarding user={user} profile={driverProfile} onComplete={finishOnboarding} onLogout={logout} />;

  return <>
    {!online && <div className="offline-bar" role="status">You're offline. WeHaul will update when you reconnect.</div>}
    <HomePage user={user} onAuthenticated={authenticate} initialRequest={initialRequest} onRequestPrefillConsumed={() => setInitialRequest(null)} onLogout={logout} trips={trips} vehicles={vehicles} availableTrips={availableTrips} loading={loading} error={error} onTripCreated={() => loadData({ quiet: true })} onTripAccepted={() => loadData({ quiet: true })} onVehiclesChanged={setVehicles} connection={connection} locationSharing={locationSharing} notify={notify} driverProfile={driverProfile} onToggleOnline={toggleOnline} onUserUpdated={updateUser} onDriverProfileUpdated={(data) => setDriverProfile((current) => ({ ...current, ...data }))} />
    {user && <div className="toast-stack" role="status" aria-live="polite">{toasts.map((toast) => <div key={toast.id} className={`toast toast-${toast.tone}`} onClick={() => setToasts((current) => current.filter((item) => item.id !== toast.id))}><strong>{toast.title}</strong>{toast.body && <p>{toast.body}</p>}<button aria-label="Dismiss">×</button></div>)}</div>}
    <ConfirmHost />
  </>;
}

// While a driver has an active job, their GPS position is sent automatically
// (like a ride-hailing driver app) so the customer sees the truck move.
function useDriverLocationSharing(user, trips) {
  const activeTrip = user?.role === 'driver' ? trips.find((trip) => trip.driver_id === user.id && DRIVER_ACTIVE_STATUSES.includes(trip.status)) : null;
  const activeTripId = activeTrip?.id;
  const [state, setState] = useState({ status: 'off', message: '' });
  const lastSent = useRef(0);
  const pending = useRef(null);

  useEffect(() => {
    if (!activeTripId) { setState({ status: 'off', message: '' }); return undefined; }
    if (!navigator.geolocation) { setState({ status: 'unsupported', message: 'This browser cannot share location. Customers will not see you on the map.' }); return undefined; }
    let cancelled = false;
    let timer = null;
    setState({ status: 'waiting', message: 'Waiting for GPS…' });

    async function send(coords) {
      lastSent.current = Date.now();
      try {
        await updateDriverLocation(activeTripId, coords.latitude, coords.longitude);
        if (!cancelled) setState({ status: 'sharing', message: 'Sharing your live location with the customer', accuracy: Math.round(coords.accuracy || 0), at: Date.now() });
      } catch (error) {
        if (!cancelled) setState({ status: 'error', message: error.status === 0 ? 'Connection lost. Your location will resume when you are back online.' : error.message });
      }
    }

    const watchId = navigator.geolocation.watchPosition(({ coords }) => {
      // Throttle: send at most every few seconds, but always send the latest position.
      const wait = LOCATION_SEND_INTERVAL_MS - (Date.now() - lastSent.current);
      if (wait <= 0) { send(coords); return; }
      pending.current = coords;
      if (!timer) timer = window.setTimeout(() => { timer = null; if (pending.current && !cancelled) send(pending.current); pending.current = null; }, wait);
    }, (error) => {
      if (cancelled) return;
      setState(error.code === error.PERMISSION_DENIED
        ? { status: 'denied', message: 'Location permission is off. Allow it in your browser so the customer can see you on the map.' }
        : { status: 'error', message: 'Could not read your GPS position. Make sure location services are on.' });
    }, { enableHighAccuracy: true, maximumAge: 3000, timeout: 20000 });

    return () => { cancelled = true; window.clearTimeout(timer); navigator.geolocation.clearWatch(watchId); };
  }, [activeTripId]);

  return { ...state, tripId: activeTripId };
}

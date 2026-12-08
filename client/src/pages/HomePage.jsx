import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import AuthPanel from '../components/AuthPanel.jsx';
import DriverRequests from '../components/DriverRequests.jsx';
import Icon from '../components/Icon.jsx';
import RequestForm from '../components/RequestForm.jsx';
import StatusBadge from '../components/StatusBadge.jsx';
import TripCard from '../components/TripCard.jsx';
import TripDetailsModal from '../components/TripDetailsModal.jsx';
import VehicleCard from '../components/VehicleCard.jsx';
import WeHaulLogo from '../components/WeHaulLogo.jsx';
import AddressMap from '../components/LazyMap.jsx';
import { EmailVerifyBanner } from '../components/AccountLinks.jsx';
import AccountPage from '../components/AccountPage.jsx';
import SupportPage from '../components/SupportPage.jsx';
import AdminPage from '../components/AdminPage.jsx';
import { NotificationsToggle } from '../components/NotificationsToggle.jsx';
import { addVehicle, geoReverse, geoSearch, setVehicleActive } from '../services/api.js';
import { haptic, usePullToRefresh } from '../services/native.js';
import { ACTIVE_STATUSES as activeStatuses, VEHICLE_LABELS, driverEarnings, liveEta, formatAge, money, shortAddress, tripPoints, vehicleLabel } from '../services/tripLive.js';

export default function HomePage({ user, onAuthenticated, initialRequest, onRequestPrefillConsumed, onLogout, trips, vehicles, availableTrips, loading, error, onTripCreated, onTripAccepted, onVehiclesChanged, connection, locationSharing, driverProfile, onToggleOnline, onUserUpdated, onDriverProfileUpdated }) {
  const [page, setPageState] = useState('overview');
  const [tripFilter, setTripFilter] = useState('all');
  const [selectedTrip, setSelectedTrip] = useState(null);
  const pageRef = useRef(page);
  pageRef.current = page;
  const scrollMemory = useRef({});

  useEffect(() => {
    if (!user) return;
    const start = initialRequest ? 'request' : 'overview';
    scrollMemory.current = {};
    window.history.replaceState({ ...(window.history.state || {}), wehaulPage: start, fromHome: false, wehaulAuth: undefined }, '');
    setPageState(start); setTripFilter('all'); setSelectedTrip(null);
  }, [user?.id, user?.role]);

  // Tabs work like a phone app: Back from any tab returns to Home, and Back on Home leaves.
  const setPage = useCallback((next) => {
    const current = pageRef.current;
    if (next === current) { window.scrollTo({ top: 0, behavior: 'smooth' }); return; }
    scrollMemory.current[current] = window.scrollY;
    const state = window.history.state || {};
    if (next === 'overview' && state.fromHome) { window.history.back(); return; }
    if (current === 'overview') window.history.pushState({ ...state, wehaulPage: next, fromHome: true, overlay: undefined }, '');
    else window.history.replaceState({ ...state, wehaulPage: next }, '');
    setPageState(next);
  }, []);
  useEffect(() => {
    function onPop(event) {
      const next = event.state?.wehaulPage;
      if (!next || next === pageRef.current) return;
      scrollMemory.current[pageRef.current] = window.scrollY;
      setPageState(next);
    }
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);
  useLayoutEffect(() => { window.scrollTo(0, scrollMemory.current[page] || 0); }, [page]);
  const { pull, refreshing } = usePullToRefresh(onTripCreated, { enabled: Boolean(user) && !['account', 'admin', 'request', 'support'].includes(page) && !selectedTrip });
  const isDriver = user?.role === 'driver';
  const navItems = isDriver
    ? [{ id: 'overview', label: 'Overview', icon: 'grid' }, { id: 'requests', label: 'Job requests', icon: 'route', count: availableTrips.length }, { id: 'fleet', label: 'My fleet', icon: 'fleet' }, { id: 'support', label: 'Support', icon: 'help' }, { id: 'account', label: 'Account', icon: 'user' }]
    : [{ id: 'overview', label: 'Overview', icon: 'grid' }, { id: 'trips', label: 'My trips', icon: 'route' }, { id: 'request', label: 'New request', icon: 'plus' }, { id: 'support', label: 'Support', icon: 'help' }, { id: 'account', label: 'Account', icon: 'user' }];

  if (user?.is_admin) navItems.push({ id: 'admin', label: 'Admin', icon: 'shield' });
  const activeTrips = useMemo(() => trips.filter((trip) => activeStatuses.includes(trip.status)), [trips]);
  const completedTrips = trips.filter((trip) => trip.status === 'delivered');
  const paidTrips = trips.filter((trip) => trip.payment_status === 'paid');
  const paidTotal = paidTrips.reduce((sum, trip) => sum + Number(trip.total_price ?? 0), 0);
  const filteredTrips = trips.filter((trip) => {
    if (tripFilter === 'active') return activeStatuses.includes(trip.status);
    if (tripFilter === 'delivered') return trip.status === 'delivered';
    if (tripFilter === 'cancelled') return trip.status === 'cancelled';
    return true;
  });
  const firstName = user?.full_name?.trim().split(/\s+/)[0] || 'there';

  // The open trip screen always shows the freshest copy pushed by the live stream.
  const closeTrip = useCallback(() => setSelectedTrip(null), []);

  // When a live trip finishes, open it so the customer can rate the driver right away.
  const previousStatuses = useRef(null);
  useEffect(() => {
    const before = previousStatuses.current;
    previousStatuses.current = new Map(trips.map((trip) => [trip.id, trip.status]));
    if (!before || isDriver) return;
    const justDelivered = trips.find((trip) => trip.status === 'delivered' && before.get(trip.id) && before.get(trip.id) !== 'delivered');
    if (justDelivered) setSelectedTrip(justDelivered);
  }, [trips, isDriver]);
  const liveSelectedTrip = selectedTrip ? ([...trips, ...availableTrips].find((trip) => trip.id === selectedTrip.id) || selectedTrip) : null;

  if (!user) return <PublicHome onAuthenticated={onAuthenticated} />;

  const pageContent = () => {
    if (page === 'admin' && user.is_admin) return <AdminPage />;
    if (page === 'support') return <SupportPage user={user} />;
    if (page === 'account') return <AccountPage user={user} driverProfile={driverProfile} onUserUpdated={onUserUpdated} onDriverProfileUpdated={onDriverProfileUpdated} onLogout={onLogout} />;
    if (loading) return <LoadingState />;

    if (isDriver) {
      const online = Boolean(driverProfile?.is_online);
      const onlineCard = <OnlineCard profile={driverProfile} onToggle={onToggleOnline} />;
      if (page === 'requests') return activeTrips.length > 0
        ? <LiveTripPanel trip={activeTrips[0]} role="driver" onView={setSelectedTrip} extraCount={activeTrips.length - 1} />
        : online ? <>{onlineCard}<DriverRequests trips={availableTrips} vehicles={vehicles} onAccepted={onTripAccepted} onNavigate={setPage} /></> : onlineCard;
      if (page === 'fleet') return <FleetPage vehicles={vehicles} onVehiclesChanged={onVehiclesChanged} />;
      return <>
        <MetricGrid cards={[
          { label: 'Open jobs', value: availableTrips.length, note: availableTrips.length ? 'Ready for your vehicle' : 'No new jobs right now', icon: 'route', tone: 'amber' },
          { label: 'Active jobs', value: activeTrips.length, note: 'Accepted and in progress', icon: 'clock', tone: 'blue' },
          { label: 'Earnings', value: money(driverEarnings(paidTotal)), note: `${paidTrips.length} paid ${paidTrips.length === 1 ? 'job' : 'jobs'} · simulated`, icon: 'check', tone: 'green' },
        ]} />
        {activeTrips.length === 0 && onlineCard}
        {activeTrips.length > 0 ? <LiveTripPanel trip={activeTrips[0]} role="driver" onView={setSelectedTrip} extraCount={activeTrips.length - 1} /> : !online ? null : <div className="content-section"><div className="section-heading"><div><span className="eyebrow">FIND YOUR NEXT JOB</span><h2>Requests near you</h2></div><button className="text-button" onClick={() => setPage('requests')}>View all <Icon name="chevron" size={16} /></button></div><DriverRequests trips={availableTrips.slice(0, 2)} vehicles={vehicles} onAccepted={onTripAccepted} onNavigate={setPage} showTitle={false} /></div>}
        {activeTrips.length > 1 && <TripListSection driverView title="Other active jobs" trips={activeTrips.slice(1)} onView={setSelectedTrip} />}
        <TripListSection driverView title="Recent jobs" trips={trips.filter((trip) => !activeStatuses.includes(trip.status)).slice(0, 4)} onView={setSelectedTrip} emptyTitle="No completed jobs yet" emptyCopy="Jobs you finish will appear here." />
      </>;
    }

    if (page === 'request') return activeTrips.length > 0
      ? <LiveTripPanel trip={activeTrips[0]} role="customer" onView={setSelectedTrip} extraCount={activeTrips.length - 1} />
      : <div className="request-page-layout"><div className="request-page-copy"><span className="eyebrow">NEW DELIVERY</span><h2>Where are we hauling?</h2><p>Enter your pickup and drop-off, compare vehicles, and request at an upfront price.</p><div className="request-steps"><span><i>1</i> Add locations</span><span><i>2</i> Choose a vehicle</span><span><i>3</i> Track your driver live</span></div></div><RequestForm user={user} onUserUpdated={onUserUpdated} initialValues={initialRequest} onPrefillConsumed={onRequestPrefillConsumed} onRequested={(trip) => { setPage('overview'); onTripCreated(); setSelectedTrip(trip); }} /></div>;
    if (page === 'trips') return <>
      <div className="filter-tabs" role="tablist" aria-label="Filter trips">{[['all', 'All trips'], ['active', 'In progress'], ['delivered', 'Delivered'], ['cancelled', 'Cancelled']].map(([value, label]) => <button key={value} className={tripFilter === value ? 'active' : ''} onClick={() => setTripFilter(value)} role="tab" aria-selected={tripFilter === value}>{label}</button>)}</div>
      <TripListSection plain trips={filteredTrips} onView={setSelectedTrip} emptyTitle="No trips in this list" emptyCopy="When you request a haul, it will show up here." />
    </>;

    return <>
      <MetricGrid cards={[
        { label: 'Active trips', value: activeTrips.length, note: activeTrips.length ? 'Moving through the delivery flow' : 'No trips in progress', icon: 'route', tone: 'amber' },
        { label: 'Completed', value: completedTrips.length, note: 'Successfully delivered', icon: 'check', tone: 'green' },
        { label: 'Total spent', value: money(paidTotal), note: 'Simulated payments', icon: 'clock', tone: 'blue' },
      ]} />
      {activeTrips.length > 0 ? <LiveTripPanel trip={activeTrips[0]} role="customer" onView={setSelectedTrip} extraCount={activeTrips.length - 1} /> : <section className="featured-panel"><div className="featured-copy"><span className="eyebrow">READY WHEN YOU ARE</span><h2>Need to move something?</h2><p>Set your pickup and destination. WeHaul will show a route and estimated price before you request.</p><button className="primary-button feature-button" onClick={() => setPage('request')}><Icon name="plus" size={18} /> Request a haul</button></div><div className="featured-route" aria-hidden="true"><span className="route-pin start"><Icon name="pin" size={19} /></span><span className="route-dash" /><span className="route-pin end"><Icon name="pin" size={19} /></span></div></section>}
    </>;
  };

  const showingActiveTrip = page === 'request' && !isDriver && activeTrips.length > 0;
  const title = page === 'support' ? 'Help & support' : page === 'account' ? 'Your account' : page === 'admin' ? 'WeHaul admin' : isDriver
    ? page === 'requests' ? 'Job requests' : page === 'fleet' ? 'My fleet' : 'Driver overview'
    : showingActiveTrip ? 'Your current trip' : page === 'request' ? 'New haul request' : page === 'trips' ? 'My trips' : 'Customer overview';
  const subtitle = page === 'support' ? 'Answers to common questions, or chat with us.' : page === 'account' ? 'Your details, sign-in and notifications.' : page === 'admin' ? 'People, trips and support tools.' : isDriver
    ? page === 'fleet' ? 'Your vehicles and availability.' : page === 'requests' ? 'Review open jobs and choose the right vehicle.' : 'Your jobs, requests, and fleet at a glance.'
    : page === 'request' ? 'A few details help us plan your delivery.' : page === 'trips' ? 'Track your requests and review past deliveries.' : 'Manage your deliveries from one simple dashboard.';

  return <div className="app-shell app-workspace">
    <header className="app-header"><button className="app-brand" onClick={() => setPage('overview')} aria-label="WeHaul home"><WeHaulLogo /></button><div className="header-account"><span className={`connection-pill ${connection}`} title={connection === 'live' ? 'Live updates on' : 'Reconnecting to live updates'}><i />{connection === 'live' ? 'Live' : 'Reconnecting…'}</span><button className="account-avatar" onClick={() => setPage('account')} aria-label="Your account">{getInitials(user.full_name)}</button><div className="account-copy"><strong>{user.full_name}</strong><small>{isDriver ? 'Driver account' : 'Customer account'}</small></div><button className="header-button" onClick={onLogout}><Icon name="logout" size={17} /><span>Log out</span></button></div></header>
    <div className="workspace-layout"><aside className="desktop-sidebar"><div className="sidebar-label">WORKSPACE</div><NavList items={navItems} page={page} onNavigate={setPage} /><button type="button" className="sidebar-help" onClick={() => setPage('support')}><span className="help-dot" /><strong>Need help?</strong><p>Read the FAQ or chat with the WeHaul team.</p></button><div className="sidebar-footer">WEHAUL · MVP</div></aside>
      <main className="dashboard-main">{(pull > 0 || refreshing) && <div className={`ptr ${refreshing ? 'is-refreshing' : ''} ${pull >= 1 ? 'is-ready' : ''}`} style={{ '--pull': Math.min(pull, 1.4) }} aria-hidden="true"><span className="ptr-spinner" /></div>}<div className="page-heading"><div><span className="page-kicker">{isDriver ? 'DRIVER PORTAL' : 'CUSTOMER PORTAL'}</span><h1>{page === 'overview' ? `${trips.length ? 'Welcome back' : 'Welcome'}, ${firstName}` : title}</h1><p>{subtitle}</p></div>{page !== 'request' && !isDriver && <button className="primary-button heading-action" onClick={() => setPage('request')}><Icon name="plus" size={17} /> New request</button>}</div>{['overview', 'account'].includes(page) && <EmailVerifyBanner user={user} />}{isDriver && ['overview', 'requests'].includes(page) && ['denied', 'error', 'unsupported'].includes(locationSharing?.status) && <div className="workspace-warning"><span>!</span><div><strong>The customer can't see your location</strong><p>{locationSharing.message}</p></div></div>}{error && <div className="workspace-warning"><span>!</span><div><strong>Trip data is temporarily unavailable</strong><p>{error}</p></div><button onClick={onTripCreated}>Retry</button></div>}<div key={`${user.id}-${page}`} className="page-transition">{pageContent()}</div></main>
    </div>
    <MobileNav items={navItems} page={page} onNavigate={(id) => { haptic(6); setPage(id); }} />
    <TripDetailsModal trip={liveSelectedTrip} user={user} onClose={closeTrip} onChanged={onTripCreated} locationSharing={locationSharing} />
  </div>;
}

function PublicHome({ onAuthenticated }) {
  const [authMode, setAuthMode] = useState(null);
  const [signupRole, setSignupRole] = useState('customer');
  const [infoPage, setInfoPage] = useState(null);
  const [theme, setTheme] = useState(() => window.localStorage.getItem('wehaul-theme') === 'dark' ? 'dark' : 'light');
  const [city, setCity] = useState('Detecting your location…');
  const [cityViewbox, setCityViewbox] = useState(() => {
    try { return JSON.parse(window.localStorage.getItem('wehaul-city-viewbox') || 'null'); } catch { return null; }
  });
  const [isEditingCity, setIsEditingCity] = useState(false);
  const [cityDraft, setCityDraft] = useState('');
  const [citySuggestions, setCitySuggestions] = useState([]);
  const [routeDraft, setRouteDraft] = useState({ pickup_address: '', dropoff_address: '', pickup_point: null, dropoff_point: null });

  useEffect(() => { window.localStorage.setItem('wehaul-theme', theme); }, [theme]);

  useEffect(() => {
    const query = cityDraft.trim();
    if (!isEditingCity || query.length < 2) { setCitySuggestions([]); return undefined; }
    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      try {
        setCitySuggestions(await geoSearch(query, { limit: 5, signal: controller.signal }));
      } catch (error) {
        if (error.name !== 'AbortError') setCitySuggestions([]);
      }
    }, 300);
    return () => { window.clearTimeout(timer); controller.abort(); };
  }, [cityDraft, isEditingCity]);

  useEffect(() => {
    const savedCity = window.localStorage.getItem('wehaul-city');
    if (!navigator.geolocation) {
      setCity(savedCity || 'Location unavailable');
      return undefined;
    }
    let cancelled = false;
    navigator.geolocation.getCurrentPosition(async ({ coords }) => {
      try {
        const result = await geoReverse(coords.latitude, coords.longitude, { precision: 'city' });
        if (!result) throw new Error('Reverse geocoding failed');
        const address = result.address || {};
        const cityName = address.city || address.town || address.village || address.municipality || address.county;
        const detectedCity = [cityName, address.state || address.country].filter(Boolean).join(', ');
        if (!detectedCity) throw new Error('City not found');
        if (!cancelled) {
          const viewbox = toNominatimViewbox(result.boundingbox);
          setCity(detectedCity);
          setCityViewbox(viewbox);
          window.localStorage.setItem('wehaul-city', detectedCity);
          if (viewbox) window.localStorage.setItem('wehaul-city-viewbox', JSON.stringify(viewbox));
        }
      } catch {
        if (!cancelled) setCity(savedCity || 'Location unavailable');
      }
    }, () => {
      if (!cancelled) setCity(savedCity || 'Location unavailable');
    }, { enableHighAccuracy: false, timeout: 10000, maximumAge: 300000 });
    return () => { cancelled = true; };
  }, []);

  // Log in / sign up is its own screen. It gets a history entry so the phone's
  // back button (or swipe back) returns to the address form instead of leaving the site.
  useEffect(() => {
    function onPopState(event) { setAuthMode(event.state?.wehaulAuth || null); }
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);
  useEffect(() => { window.scrollTo(0, 0); }, [authMode]);

  function openAuth(mode, role = 'customer') {
    setInfoPage(null);
    setSignupRole(role);
    if (window.history.state?.wehaulAuth) window.history.replaceState({ wehaulAuth: mode }, '');
    else window.history.pushState({ wehaulAuth: mode }, '');
    setAuthMode(mode);
  }
  function closeAuth() {
    if (window.history.state?.wehaulAuth) window.history.back();
    else setAuthMode(null);
  }
  function openInfo(page) { setInfoPage(page); }
  function chooseCitySuggestion(suggestion) {
    const address = suggestion.address || {};
    const name = address.city || address.town || address.village || address.municipality || address.hamlet || address.county || address.postcode || suggestion.name;
    const selectedCity = [name, address.state].filter(Boolean).join(', ');
    if (!selectedCity) return;
    const viewbox = toNominatimViewbox(suggestion.boundingbox);
    setCity(selectedCity);
    setCityViewbox(viewbox);
    setCityDraft('');
    setCitySuggestions([]);
    setIsEditingCity(false);
    window.localStorage.setItem('wehaul-city', selectedCity);
    if (viewbox) window.localStorage.setItem('wehaul-city-viewbox', JSON.stringify(viewbox));
    else window.localStorage.removeItem('wehaul-city-viewbox');
  }
  async function saveTypedCity(event) {
    event.preventDefault();
    const query = cityDraft.trim();
    if (!query) return;
    try {
      const [result] = await geoSearch(query, { limit: 1 });
      if (result) { chooseCitySuggestion(result); return; }
    } catch { /* Keep the user's typed city when geocoding is unavailable. */ }
    setCity(query);
    setCityViewbox(null);
    window.localStorage.setItem('wehaul-city', query);
    window.localStorage.removeItem('wehaul-city-viewbox');
    setCityDraft('');
    setCitySuggestions([]);
    setIsEditingCity(false);
  }
  function finishAuthentication(authenticatedUser) {
    const hasRoute = routeDraft.pickup_address.trim() && routeDraft.dropoff_address.trim();
    onAuthenticated(authenticatedUser, hasRoute ? routeDraft : null);
  }

  const hasRoute = Boolean(routeDraft.pickup_address.trim() && routeDraft.dropoff_address.trim());

  return <div className={`public-shell ${authMode ? 'is-auth' : ''}`} data-theme={theme}>
    <header className="public-header">
      {authMode
        ? <button className="auth-back" type="button" onClick={closeAuth} aria-label="Back"><Icon name="chevron" size={20} /><span>Back</span></button>
        : <a className="app-brand" href="#top" aria-label="WeHaul home"><WeHaulLogo /></a>}
      {authMode && <span className="auth-header-logo"><WeHaulLogo /></span>}
      {!authMode && <nav className="public-links" aria-label="Account"><button className="nav-login" onClick={() => openAuth('login')}>Log in</button><button className="primary-button public-header-cta" onClick={() => openAuth('register')}>Sign up</button></nav>}
    </header>
    {authMode ? <main className="public-main auth-screen">
      <section id="auth-section" className="auth-card">
        {hasRoute && <div className="auth-route-summary"><span className="eyebrow">YOUR ROUTE</span><p><i className="pickup-marker" />{shortAddress(routeDraft.pickup_address)}</p><p><i className="dropoff-marker" />{shortAddress(routeDraft.dropoff_address)}</p><small>{authMode === 'register' ? 'Create an account to see prices for this route.' : 'Log in to see prices for this route.'}</small></div>}
        <span className="eyebrow">{authMode === 'register' ? 'JOIN WEHAUL' : 'WELCOME BACK'}</span>
        <h2>{authMode === 'register' ? (signupRole === 'driver' ? 'Drive with WeHaul' : 'Create your account') : 'Log in to WeHaul'}</h2>
        <p>{authMode === 'register' ? (signupRole === 'driver' ? 'Earn with your pickup, van or truck. Set your own hours and area.' : 'Set up an account to request or accept a haul.') : 'Sign in to continue to your WeHaul account.'}</p>
        <AuthPanel key={`${authMode}-${signupRole}`} initialMode={authMode} initialRole={signupRole} onAuthenticated={finishAuthentication} />
      </section>
    </main> : <main id="top" className="public-main">
      <section className="public-intro">
        <div className="location-row"><Icon name="pin" size={19} /><strong>{city}</strong>{isEditingCity ? <form className="city-edit-form" onSubmit={saveTypedCity}><div className="city-search-wrap"><input autoFocus value={cityDraft} onChange={(event) => setCityDraft(event.target.value)} placeholder="City or ZIP code" aria-label="Search city or ZIP code" autoComplete="postal-code" />{citySuggestions.length > 0 && <div className="city-suggestions" role="listbox" aria-label="City suggestions">{citySuggestions.map((suggestion) => <button type="button" role="option" key={suggestion.place_id} onMouseDown={(event) => event.preventDefault()} onClick={() => chooseCitySuggestion(suggestion)}>{suggestion.display_name}</button>)}</div>}</div><button type="submit">Save</button><button type="button" onClick={() => { setIsEditingCity(false); setCitySuggestions([]); }}>Cancel</button></form> : <button className="change-city-button" type="button" onClick={() => { setCityDraft(['Detecting your location…', 'Location unavailable'].includes(city) ? '' : city); setIsEditingCity(true); }}>Change city</button>}</div>
        <h1>Haul <span>anywhere.</span></h1>
        <p>Enter your pickup and drop-off locations to see your route estimate.</p>
        <PublicAddressForm value={routeDraft} onChange={setRouteDraft} onContinue={() => openAuth('register')} city={city} cityViewbox={cityViewbox} />
      </section>
      <section className="drive-cta"><div><strong>Have a pickup, van or truck?</strong><p>Earn 80% of every job you take. You choose when and where.</p></div><button type="button" className="secondary-button" onClick={() => openAuth('register', 'driver')}>Drive with WeHaul <Icon name="chevron" size={16} /></button></section>
    </main>}
    <footer className="public-footer">
      <div className="footer-brand"><WeHaulLogo /><small>Local hauling, made simple.</small></div>
      <nav className="footer-links" aria-label="More information"><button onClick={() => openInfo('faq')}>FAQ</button><button onClick={() => openInfo('about')}>About</button><a className="footer-link" href="/terms.html">Terms</a><a className="footer-link" href="/privacy.html">Privacy</a></nav>
      <div className="footer-meta"><button className="theme-toggle" type="button" onClick={() => setTheme((current) => current === 'light' ? 'dark' : 'light')} aria-label={`Switch to ${theme === 'light' ? 'dark' : 'light'} mode`} title={`Switch to ${theme === 'light' ? 'dark' : 'light'} mode`}><span aria-hidden="true">{theme === 'light' ? '☼' : '☾'}</span></button></div>
    </footer>
    {infoPage && <InfoDialog page={infoPage} onClose={() => setInfoPage(null)} />}
  </div>;
}


function toNominatimViewbox(boundingbox) {
  if (!Array.isArray(boundingbox) || boundingbox.length !== 4) return null;
  const [south, north, west, east] = boundingbox.map(Number);
  if (![south, north, west, east].every(Number.isFinite)) return null;
  return [west, south, east, north];
}

function PublicAddressForm({ value, onChange, onContinue, cityViewbox }) {
  const [activeField, setActiveField] = useState('');
  const [suggestions, setSuggestions] = useState({ pickup_address: [], dropoff_address: [] });
  const [lookupError, setLookupError] = useState('');

  useEffect(() => {
    const field = activeField;
    const query = value[field]?.trim();
    if (!field || !query || query.length < 2) {
      if (field) setSuggestions((current) => ({ ...current, [field]: [] }));
      return undefined;
    }
    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      try {
        const results = await geoSearch(query, { limit: 5, viewbox: cityViewbox, autocomplete: true, signal: controller.signal });
        setSuggestions((current) => ({ ...current, [field]: results }));
        setLookupError('');
      } catch (error) {
        if (error.name !== 'AbortError') {
          setSuggestions((current) => ({ ...current, [field]: [] }));
          setLookupError(error.message);
        }
      }
    }, 350);
    return () => { window.clearTimeout(timer); controller.abort(); };
  }, [activeField, value.pickup_address, value.dropoff_address, cityViewbox]);

  function updateField(field, text) {
    const pointField = field === 'pickup_address' ? 'pickup_point' : 'dropoff_point';
    onChange({ ...value, [field]: text, [pointField]: null });
    setActiveField(field);
  }

  function selectSuggestion(field, suggestion) {
    const pointField = field === 'pickup_address' ? 'pickup_point' : 'dropoff_point';
    onChange({ ...value, [field]: suggestion.display_name, [pointField]: { lat: Number(suggestion.lat), lng: Number(suggestion.lon), label: suggestion.display_name } });
    setSuggestions((current) => ({ ...current, [field]: [] }));
    setActiveField('');
    setLookupError('');
  }

  function submit(event) {
    event.preventDefault();
    setActiveField('');
    onContinue();
  }

  return <form className="public-address-form" onSubmit={submit}>
    <div className="public-address-grid">
      <label className="public-address-field"><span><i className="pickup-marker" />Pickup address</span><input name="pickup_address" value={value.pickup_address} onChange={(event) => updateField('pickup_address', event.target.value)} onFocus={() => setActiveField('pickup_address')} onBlur={() => window.setTimeout(() => setActiveField(''), 160)} placeholder="Enter pickup address" autoComplete="street-address" required />{activeField === 'pickup_address' && suggestions.pickup_address.length > 0 && <PublicSuggestionList field="pickup_address" suggestions={suggestions.pickup_address} onSelect={selectSuggestion} />}</label>
      <label className="public-address-field"><span><i className="dropoff-marker" />Drop-off address</span><input name="dropoff_address" value={value.dropoff_address} onChange={(event) => updateField('dropoff_address', event.target.value)} onFocus={() => setActiveField('dropoff_address')} onBlur={() => window.setTimeout(() => setActiveField(''), 160)} placeholder="Enter destination" autoComplete="street-address" required />{activeField === 'dropoff_address' && suggestions.dropoff_address.length > 0 && <PublicSuggestionList field="dropoff_address" suggestions={suggestions.dropoff_address} onSelect={selectSuggestion} />}</label>
    </div>
    <div className="public-address-actions"><button className="primary-button" type="submit">See prices <Icon name="chevron" size={16} /></button><span>Sign up or log in to continue.</span></div>
    {lookupError && <p className="public-lookup-error">{lookupError} You can still enter the full address manually.</p>}
  </form>;
}

function PublicSuggestionList({ field, suggestions, onSelect }) {
  return <div className="public-address-suggestions" role="listbox" aria-label={field === 'pickup_address' ? 'Pickup address suggestions' : 'Drop-off address suggestions'}>{suggestions.map((suggestion) => <button type="button" role="option" key={suggestion.place_id} onMouseDown={(event) => event.preventDefault()} onClick={() => onSelect(field, suggestion)}>{suggestion.display_name}</button>)}</div>;
}

function InfoDialog({ page, onClose }) {
  const faqs = [
    ['What can I move with WeHaul?', 'Furniture and other bulky items that fit one of the available vehicle types.'],
    ['How is the price calculated?', 'You see an upfront price before you request. It uses the vehicle, the driving distance, and the drive time, with a minimum fare per vehicle.'],
    ['Will WeHaul charge my card?', 'No. Payments are simulated in this version: you choose a demo card or cash, and the trip is marked as paid on delivery. No real money moves.'],
    ['Can I cancel?', 'Yes. Cancelling is free until your driver starts driving to the pickup. After that a simulated $10 fee applies. Once your items are picked up the trip can no longer be cancelled.'],
    ['Can I choose the exact pickup point?', 'Yes. Enter an address, then adjust the pickup marker on the map. The address and point stay linked.'],
    ['How does a driver get my request?', 'A signed-in driver can view available requests and accept one with an eligible vehicle.'],
  ];
  const info = { title: 'About WeHaul', copy: 'WeHaul is a senior project prototype for arranging local transport of furniture and other bulky items. Customers can request a haul, and drivers can review and accept available jobs.' };
  return <div className="info-backdrop" onClick={(event) => { if (event.target === event.currentTarget) onClose(); }}><section className={`info-dialog ${page === 'faq' ? 'faq-dialog' : ''}`} role="dialog" aria-modal="true" aria-labelledby="info-dialog-title"><button className="auth-close" onClick={onClose} aria-label="Close">×</button><span className="eyebrow">WEHAUL</span><h2 id="info-dialog-title">{page === 'faq' ? 'Frequently asked questions' : info.title}</h2>{page === 'faq' ? <div className="faq-list">{faqs.map(([question, answer]) => <article key={question}><h3>{question}</h3><p>{answer}</p></article>)}</div> : <p>{info.copy}</p>}<button className="primary-button" onClick={onClose}>Close</button></section></div>;
}

function Benefit({ number, title, copy }) {
  return <div className="benefit"><span>{number}</span><div><strong>{title}</strong><p>{copy}</p></div></div>;
}

function NavList({ items, page, onNavigate }) {
  return <nav className="workspace-nav">{items.map((item) => <button key={item.id} className={`nav-item ${page === item.id ? 'active' : ''}`} onClick={() => onNavigate(item.id)}><Icon name={item.icon} size={19} /><span>{item.label}</span>{item.count > 0 && <small>{item.count}</small>}</button>)}</nav>;
}

const SHORT_LABELS = { Overview: 'Home', 'Job requests': 'Jobs', 'New request': 'Request', 'My fleet': 'Fleet', 'My trips': 'Trips' };

function MobileNav({ items, page, onNavigate }) {
  return <nav className="mobile-nav" aria-label="Main navigation">{items.map((item) => <button key={item.id} className={page === item.id ? 'active' : ''} onClick={() => onNavigate(item.id)}><span className="mobile-nav-icon"><Icon name={item.icon} size={20} /></span><span>{SHORT_LABELS[item.label] || item.label}</span>{item.count > 0 && <i>{item.count}</i>}</button>)}</nav>;
}

function MetricGrid({ cards }) {
  return <section className="metric-grid">{cards.map((card) => <article className="metric-card" key={card.label}><span className={`metric-icon ${card.tone}`}><Icon name={card.icon} size={19} /></span><div><span className="metric-label">{card.label}</span><strong className="metric-value">{card.value}</strong><small>{card.note}</small></div></article>)}</section>;
}

function TripListSection({ title, plain = false, driverView = false, trips, onView, emptyTitle, emptyCopy }) {
  return <section className={`content-section ${plain ? 'is-plain' : ''}`}>{plain ? trips.length > 0 && <p className="section-count list-count">{trips.length} {trips.length === 1 ? 'trip' : 'trips'}</p> : <div className="section-heading"><div><span className="eyebrow">YOUR WEHAUL ACTIVITY</span><h2>{title}</h2></div>{trips.length > 0 && <span className="section-count">{trips.length} {trips.length === 1 ? 'trip' : 'trips'}</span>}</div>}{trips.length ? <div className="trip-list">{trips.map((trip) => <TripCard key={trip.id} trip={trip} onView={onView} driverView={driverView} />)}</div> : <div className="empty-state-card"><span className="empty-icon"><Icon name="route" size={22} /></span><strong>{emptyTitle || 'Nothing here yet'}</strong><p>{emptyCopy || 'Your activity will show here when it is available.'}</p></div>}</section>;
}

// Uber-style "current trip" card: live map, status, ETA, and one tap to the full trip screen.
function LiveTripPanel({ trip, role, onView, extraCount = 0 }) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 5000);
    return () => window.clearInterval(timer);
  }, []);
  const { pickup, dropoff, driver } = tripPoints(trip);
  const eta = liveEta(trip, now);
  const titles = role === 'customer'
    ? { requested: 'Looking for a driver…', accepted: 'Driver assigned', en_route: 'Your driver is on the way', picked_up: 'Heading to drop-off' }
    : { accepted: 'Head to the pickup', en_route: 'Driving to pickup', picked_up: 'Deliver the items' };
  return <section className="live-trip-panel">
    <div className="live-trip-copy">
      <span className="eyebrow">{role === 'customer' ? 'YOUR CURRENT TRIP' : 'CURRENT JOB'}</span>
      <h2>{titles[trip.status] || 'Trip in progress'}</h2>
      <div className="live-trip-meta"><StatusBadge status={trip.status} /><span>{vehicleLabel(trip.vehicle_type)} · {money(trip.total_price ?? trip.estimated_price)}</span></div>
      {eta ? <p className={`live-trip-eta ${eta.stale ? 'stale' : ''}`}><span className="live-dot" />{eta.minutes} min to {eta.targetLabel}{eta.ageSeconds != null && <small> · {eta.stale ? `signal lost ${formatAge(eta.ageSeconds)}` : `updated ${formatAge(eta.ageSeconds)}`}</small>}</p>
        : trip.status === 'requested' ? <p className="live-trip-eta searching"><span className="searching-pulse" />Your request is on the job board. You'll be notified the moment a driver accepts.</p>
          : <p className="live-trip-eta">{role === 'customer' ? "Waiting for the driver's location…" : 'Waiting for your GPS position…'}</p>}
      <div className="live-trip-route"><p><i className="pickup-dot" />{trip.pickup_address}</p><p><i className="dropoff-dot" />{trip.dropoff_address}</p></div>
      <button className="primary-button" onClick={() => onView(trip)}>{role === 'customer' ? 'View trip' : 'Open job'} <Icon name="chevron" size={16} /></button>
      {extraCount > 0 && <p className="active-trip-legacy-note">{role === 'customer' ? `You have ${extraCount} more active ${extraCount === 1 ? 'trip' : 'trips'}. Finish or cancel ${extraCount === 1 ? 'it' : 'them'} from My trips before requesting another.` : `You have ${extraCount} more active ${extraCount === 1 ? 'job' : 'jobs'}, listed on Home. Finish or release ${extraCount === 1 ? 'it' : 'them'} before accepting another.`}</p>}
    </div>
    {pickup && dropoff && <div className="live-trip-map"><AddressMap pickup={pickup} dropoff={dropoff} driver={driver} followDriver /></div>}
  </section>;
}

// The driver's "Go online" switch, with where they're working.
function OnlineCard({ profile, onToggle }) {
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const online = Boolean(profile?.is_online);
  async function toggle() {
    setBusy(true);
    setMessage('');
    try { await onToggle(!online); } catch (error) { setMessage(error.message); } finally { setBusy(false); }
  }
  const area = profile?.home_city ? `${profile.home_city.split(',')[0]} · ${profile.service_radius_miles} mi` : 'Your area';
  return <section className={`online-card ${online ? 'is-online' : ''}`}>
    <div className="online-card-copy">
      <span className="online-dot" aria-hidden="true" />
      <div><strong>{online ? "You're online" : "You're offline"}</strong><p>{online ? `Finding jobs near ${area}.` : `Go online to get requests near ${area}.`}</p></div>
    </div>
    <button className={online ? 'secondary-button' : 'primary-button'} onClick={toggle} disabled={busy}>{busy ? 'Saving…' : online ? 'Go offline' : 'Go online'}</button>
    {online && <NotificationsToggle compact />}
    {message && <p className="modal-error" role="alert">{message}</p>}
  </section>;
}

function FleetPage({ vehicles, onVehiclesChanged }) {
  const activeVehicles = vehicles.filter((vehicle) => vehicle.is_active);
  const [adding, setAdding] = useState(vehicles.length === 0);
  const [draft, setDraft] = useState({ type: 'standard_pickup', make_model: '', description: '' });
  const [busy, setBusy] = useState('');
  const [message, setMessage] = useState('');

  async function submit(event) {
    event.preventDefault();
    setBusy('add');
    setMessage('');
    try {
      const result = await addVehicle(draft);
      onVehiclesChanged([result.data, ...vehicles]);
      setDraft({ type: 'standard_pickup', make_model: '', description: '' });
      setAdding(false);
    } catch (error) { setMessage(error.message); } finally { setBusy(''); }
  }

  async function toggle(vehicle) {
    setBusy(vehicle.id);
    setMessage('');
    try {
      const result = await setVehicleActive(vehicle.id, !vehicle.is_active);
      onVehiclesChanged(vehicles.map((item) => item.id === vehicle.id ? result.data : item));
    } catch (error) { setMessage(error.message); } finally { setBusy(''); }
  }

  return <section className="content-section fleet-section">
    <div className="fleet-summary"><div><span className="eyebrow">YOUR DRIVER PROFILE</span><h2>Vehicles you can use</h2><p>You see and accept jobs that match an active vehicle.</p></div><strong>{activeVehicles.length} <small>active</small></strong></div>
    {vehicles.length ? <div className="vehicle-grid">{vehicles.map((vehicle) => <div className="vehicle-card-wrap" key={vehicle.id}><VehicleCard vehicle={vehicle} /><button className="vehicle-switch" role="switch" aria-checked={vehicle.is_active} disabled={busy === vehicle.id} onClick={() => { haptic(8); toggle(vehicle); }}><span>{busy === vehicle.id ? 'Saving…' : vehicle.is_active ? 'Available for jobs' : 'Not taking jobs'}</span><i aria-hidden="true" /></button></div>)}</div>
      : <div className="empty-state-card"><span className="empty-icon"><Icon name="truck" size={22} /></span><strong>Add your first vehicle</strong><p>You need at least one active vehicle to accept jobs.</p></div>}
    {adding ? <form className="vehicle-form" onSubmit={submit}>
      <label>Vehicle type<select value={draft.type} onChange={(event) => setDraft({ ...draft, type: event.target.value })}>{Object.entries(VEHICLE_LABELS).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
      <label>Year, make, and model<input value={draft.make_model} onChange={(event) => setDraft({ ...draft, make_model: event.target.value })} placeholder="2019 Ford F-150" maxLength={120} required /></label>
      <label>Notes (optional)<input value={draft.description} onChange={(event) => setDraft({ ...draft, description: event.target.value })} placeholder="8 ft bed, tie-down straps" maxLength={300} /></label>
      <div className="vehicle-form-actions"><button className="primary-button" disabled={busy === 'add'}>{busy === 'add' ? 'Adding…' : 'Add vehicle'}</button>{vehicles.length > 0 && <button type="button" className="secondary-button" onClick={() => setAdding(false)}>Cancel</button>}</div>
    </form> : <button className="secondary-button add-vehicle-button" onClick={() => setAdding(true)}><Icon name="plus" size={17} /> Add a vehicle</button>}
    {message && <p className="modal-error" role="alert">{message}</p>}
  </section>;
}

function LoadingState() {
  return <div className="skeleton-stack" role="status" aria-label="Loading your trips">
    <div className="skeleton-row">{[0, 1, 2].map((index) => <span key={index} className="skeleton skeleton-metric" />)}</div>
    <span className="skeleton skeleton-card tall" />
    <span className="skeleton skeleton-card" />
    <span className="skeleton skeleton-card" />
  </div>;
}

function getInitials(name = '') {
  return name.split(/\s+/).filter(Boolean).slice(0, 2).map((part) => part[0].toUpperCase()).join('') || 'W';
}

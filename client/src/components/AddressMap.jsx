import { useEffect, useRef, useState } from 'react';
import { getMapTiles } from '../services/api.js';
import L from 'leaflet';
import { MapContainer, Marker, Polyline, TileLayer, useMap, useMapEvents } from 'react-leaflet';
import 'leaflet/dist/leaflet.css';

// On phones a one-finger drag should scroll the page, not get stuck panning the map.
// Pinch to zoom, tap to place a point, and dragging the pins still work.
const IS_TOUCH = typeof window !== 'undefined' && window.matchMedia?.('(pointer: coarse)').matches;

function MapBounds({ points, geometry }) {
  const map = useMap();
  const key = points.map((point) => point.join(',')).join('|');
  useEffect(() => {
    if (points.length === 2) map.fitBounds(points, { padding: [35, 35] });
    else if (points.length === 1) map.setView(points[0], 14);
  }, [map, key, geometry]);
  return null;
}

// Keeps the moving truck on screen without fighting the user's own panning:
// the map refits only when the driver first appears or drives out of view.
function FollowDriver({ driver, stops }) {
  const map = useMap();
  const seen = useRef(false);
  useEffect(() => {
    if (!driver) return;
    const position = L.latLng(driver.lat, driver.lng);
    if (!seen.current || !map.getBounds().pad(-0.1).contains(position)) {
      map.fitBounds([[driver.lat, driver.lng], ...stops], { padding: [40, 40], maxZoom: 15 });
      seen.current = true;
    }
  }, [map, driver?.lat, driver?.lng]);
  return null;
}

function MapClickHandler({ onMapClick }) {
  useMapEvents({ click: (event) => onMapClick?.(event.latlng) });
  return null;
}

const pickupIcon = L.divIcon({ className: 'map-pin map-pin-pickup', html: '<span></span>', iconSize: [28, 36], iconAnchor: [14, 34] });
const dropoffIcon = L.divIcon({ className: 'map-pin map-pin-dropoff', html: '<span></span>', iconSize: [28, 36], iconAnchor: [14, 34] });
const driverIcon = L.divIcon({ className: 'map-pin map-pin-driver', html: '<span>🚚</span>', iconSize: [36, 36], iconAnchor: [18, 18] });

const FALLBACK_TILES = { url: 'https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', attribution: '&copy; OpenStreetMap contributors', maxZoom: 19 };

// Tile provider comes from the API (Geoapify in production).
export function useTiles() {
  const [tiles, setTiles] = useState(null);
  useEffect(() => { let active = true; getMapTiles().then((value) => { if (active) setTiles(value || FALLBACK_TILES); }); return () => { active = false; }; }, []);
  return tiles;
}

export default function AddressMap({ pickup, dropoff, driver, geometry = [], editable = false, followDriver = false, onMapClick, onMarkerDrag }) {
  const points = [pickup, dropoff].filter(Boolean).map((point) => [point.lat, point.lng]);
  const tiles = useTiles();
  if (points.length === 0) return null;
  return <div className="map-wrapper"><MapContainer center={points[0]} zoom={13} scrollWheelZoom={false} dragging={!IS_TOUCH} className="address-map">{tiles && <TileLayer key={tiles.url} attribution={tiles.attribution} url={tiles.url} maxZoom={tiles.maxZoom} />}<MapClickHandler onMapClick={editable ? onMapClick : undefined} />{pickup && <Marker position={[pickup.lat, pickup.lng]} icon={pickupIcon} draggable={editable} eventHandlers={{ dragend: (event) => onMarkerDrag?.('pickup', event.target.getLatLng()) }} />}{dropoff && <Marker position={[dropoff.lat, dropoff.lng]} icon={dropoffIcon} draggable={editable} eventHandlers={{ dragend: (event) => onMarkerDrag?.('dropoff', event.target.getLatLng()) }} />}{driver && <Marker position={[driver.lat, driver.lng]} icon={driverIcon} zIndexOffset={1000} />}{geometry.length > 0 && <Polyline positions={geometry} pathOptions={{ color: '#ff8b00', weight: 5 }} />}{geometry.length === 0 && points.length === 2 && <Polyline positions={points} pathOptions={{ color: '#ff8b00', weight: 4, dashArray: '8 8' }} />}<MapBounds points={points} geometry={geometry} />{followDriver && <FollowDriver driver={driver} stops={points} />}</MapContainer><div className="map-legend"><span><i className="pickup-dot" /> Pickup</span>{dropoff && <span><i className="dropoff-dot" /> Drop-off</span>}{driver && <span>🚚 Driver live location</span>}{editable && <span>Drag a pin to adjust its exact location</span>}</div></div>;
}

import { useEffect } from 'react';
import { MapContainer, TileLayer, useMap, useMapEvents } from 'react-leaflet';
import 'leaflet/dist/leaflet.css';
import { useTiles } from './AddressMap.jsx';

// A map with a pin fixed in the middle, like Uber's "Confirm pickup": the
// person moves the map under the pin, and the center is the exact spot.

function CenterWatcher({ onMove, onMoveStart }) {
  const map = useMapEvents({
    movestart: () => onMoveStart?.(),
    moveend: () => { const center = map.getCenter(); onMove({ lat: center.lat, lng: center.lng }); },
  });
  return null;
}

function Recenter({ point }) {
  const map = useMap();
  useEffect(() => { map.setView([point.lat, point.lng], Math.max(map.getZoom(), 17), { animate: false }); }, [map, point.key]);
  return null;
}

export default function PinPickerMap({ point, kind, onMove, onMoveStart, moving }) {
  const tiles = useTiles();
  return <div className={`pin-picker ${moving ? 'is-moving' : ''}`}>
    <MapContainer center={[point.lat, point.lng]} zoom={17} scrollWheelZoom className="pin-picker-map" attributionControl>
      {tiles && <TileLayer key={tiles.url} attribution={tiles.attribution} url={tiles.url} maxZoom={tiles.maxZoom} />}
      <CenterWatcher onMove={onMove} onMoveStart={onMoveStart} />
      <Recenter point={point} />
    </MapContainer>
    <span className={`pin-picker-pin map-pin map-pin-${kind}`} aria-hidden="true"><span /></span>
    <span className="pin-picker-shadow" aria-hidden="true" />
  </div>;
}

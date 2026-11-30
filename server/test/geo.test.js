import test from 'node:test';
import assert from 'node:assert/strict';
import { fromGeoapify, geoProvider, mapTiles, parseViewbox } from '../src/services/geo.js';
import { geoapifyRoute } from '../src/services/routing.js';

test('Geoapify results are turned into the shape the app reads', () => {
  const place = fromGeoapify({ place_id: 'abc', formatted: '35 N Center St, Rexburg, ID 83440, United States of America', lat: 43.8231, lon: -111.7924, city: 'Rexburg', state: 'Idaho', postcode: '83440', street: 'North Center Street', housenumber: '35', country_code: 'us', bbox: { lon1: -111.9, lat1: 43.7, lon2: -111.7, lat2: 43.9 } });
  assert.equal(place.display_name, '35 N Center St, Rexburg, ID 83440, United States of America');
  assert.equal(place.lat, '43.8231');
  assert.equal(place.address.city, 'Rexburg');
  assert.deepEqual(place.boundingbox, ['43.7', '43.9', '-111.9', '-111.7']); // south, north, west, east like Nominatim
});

test('viewbox input is validated', () => {
  assert.deepEqual(parseViewbox('-112,43.7,-111.7,43.9'), [-112, 43.7, -111.7, 43.9]);
  assert.equal(parseViewbox('1,2,3'), null);
  assert.equal(parseViewbox('a,b,c,d'), null);
  assert.equal(parseViewbox('-200,0,0,0'), null);
});

test('provider: Geoapify with a key, public OSM only on a laptop, nothing otherwise', () => {
  assert.equal(geoProvider({ GEOAPIFY_API_KEY: 'k' }), 'geoapify');
  assert.equal(geoProvider({ SUPABASE_URL: 'http://127.0.0.1:54321' }), 'nominatim');
  assert.equal(geoProvider({ SUPABASE_URL: 'https://x.supabase.co', RENDER: 'true' }), 'none');
});

test('map tiles use Geoapify with the browser key, OSM otherwise', () => {
  const tiles = mapTiles({ GEOAPIFY_TILE_KEY: 'browser-key' });
  assert.match(tiles.url, /^https:\/\/maps\.geoapify\.com\/v1\/tile\/osm-bright\/\{z\}\/\{x\}\/\{y\}\{r\}\.png\?apiKey=browser-key$/);
  assert.match(tiles.attribution, /Geoapify/);
  assert.match(mapTiles({}).url, /tile\.openstreetmap\.org/);
});

test('Geoapify routing: distance, time and route line', async () => {
  let called;
  const fetchImpl = async (url) => { called = url; return { ok: true, json: async () => ({ results: [{ distance: 5100, time: 420, geometry: [[{ lat: 43.82, lon: -111.79 }, { lat: 43.86, lon: -111.78 }]] }] }) }; };
  const route = await geoapifyRoute({ lat: 43.82, lng: -111.79 }, { lat: 43.86, lng: -111.78 }, fetchImpl, 'key-1');
  assert.match(called, /waypoints=43\.82%2C-111\.79%7C43\.86%2C-111\.78/);
  assert.match(called, /mode=drive/);
  assert.equal(route.distance_miles, 3.17);
  assert.equal(route.duration_minutes, 7);
  assert.deepEqual(route.geometry, [[43.82, -111.79], [43.86, -111.78]]);
  assert.equal(route.route_source, 'geoapify');
  assert.equal(await geoapifyRoute({ lat: 1, lng: 1 }, { lat: 2, lng: 2 }, fetchImpl, ''), null);
  const empty = async () => ({ ok: true, json: async () => ({ results: [] }) });
  await assert.rejects(geoapifyRoute({ lat: 1, lng: 1 }, { lat: 2, lng: 2 }, empty, 'k'), (error) => error.code === 'NO_ROUTE');
});

import { Router } from 'express';
import { mapTiles, parseViewbox, reversePlace, searchPlaces } from '../services/geo.js';
import { parsePoint } from '../services/routing.js';

// Public (the landing page searches addresses before sign-in); rate limited in app.js.
const router = Router();

// GET /api/geo/search?q=…&limit=5&viewbox=west,south,east,north&autocomplete=1
router.get('/search', async (request, response, next) => {
  try {
    const { q, limit, viewbox, autocomplete } = request.query;
    response.json({ data: await searchPlaces(q, { limit, viewbox: parseViewbox(viewbox), autocomplete: autocomplete === '1' }) });
  } catch (error) { next(error); }
});

// GET /api/geo/reverse?lat=…&lng=…&precision=address|city
router.get('/reverse', async (request, response, next) => {
  try {
    const point = parsePoint(request.query.lat, request.query.lng);
    if (!point) return response.status(400).json({ error: 'A valid latitude and longitude are required.' });
    return response.json({ data: await reversePlace(point.lat, point.lng, { precision: request.query.precision === 'city' ? 'city' : 'address' }) });
  } catch (error) { return next(error); }
});

// GET /api/geo/config -> map tile URL and attribution for the browser
router.get('/config', (_request, response) => {
  response.set('Cache-Control', 'public, max-age=300').json({ data: { tiles: mapTiles() } });
});

export default router;

# Real-Time Trips

**Project:** WeHaul · **Date:** November 25, 2026 · **Topic:** Uber/Lugg-style trip flow

## What changed

| Area | Before | Now |
|---|---|---|
| Price | The browser sent the distance and the server trusted it | The server calculates the route (OSRM) and the price. The client only displays the quote |
| Quote | One price for the selected vehicle | All three vehicles with an upfront price, like Uber |
| Updates | The customer polled the API every 8 s, only inside the trip modal | Live events (Server-Sent Events) for customers and drivers |
| Location | The driver had to press "Share live location" | Shared automatically while the driver has an active job |
| Job board | Updated on reload | Jobs appear and disappear live |
| Cancellation | Only before a driver accepted | The customer can cancel until pickup; the driver can release the job |
| End of trip | No rating | 1–5 star rating that opens automatically on delivery |
| Fleet | Vehicles were added directly in the database | Drivers add vehicles and turn them on or off in the app |
| Payment | Not handled | Simulated payment: demo card or cash, charged on delivery |

## Pricing

`price = max(minimum, base + per_mile × miles + per_minute × minutes)`

| Vehicle | Base | Per mile | Per minute | Minimum |
|---|---:|---:|---:|---:|
| Cargo SUV | $19.00 | $1.50 | $0.25 | $25 |
| Pickup truck | $28.50 | $1.75 | $0.30 | $35 |
| Van or trailer | $42.00 | $2.25 | $0.40 | $55 |

Rates live in `server/src/services/pricing.js`. If the routing service does not respond, the server estimates the distance as straight-line × 1.3 and says so in the quote (`route_source: "estimate"`).

## Simulated payment

There is no payment gateway and no real money. The customer picks **Demo card •••• 4242** or **Cash (demo)**. There are no fields for typing card numbers, so nobody enters real card data.

| Moment | What happens to the payment |
|---|---|
| Request | The method and a simulated authorization (`SIM-AUTH-…`) are stored. `payment_status = pending` |
| Cancel while requested or accepted | Free; stays `pending` and the trip card shows "No charge" |
| Cancel while the driver is en route | $10 cancellation fee (or the trip price, if lower). `paid` with receipt `SIM-PAY-…` |
| Driver releases the job, or no driver accepts | No charge |
| Delivery | The upfront price is charged. `paid`, `paid_at`, and receipt `SIM-PAY-…` (or `SIM-CASH-…`) |
| Driver earnings | 80% of what was paid; shown on every job and as a total on the dashboard |

The rules live in `server/src/services/pricing.js` (`CANCELLATION_FEE`, `DRIVER_SHARE`).

## Demo data

`npm run demo:reset` (in `server/`) shows how many old active trips the `@wehaul.demo` accounts have. `npm run demo:reset -- --apply` closes them without deleting anything: requested, accepted, and en-route trips are cancelled, and trips whose items were already picked up are marked delivered.

Applied on November 25, 2026: 9 demo trips cancelled and 1 completed, so the demo accounts start with no active trips.

On November 30, 2026 the demo accounts were deleted from production (their password is public). They exist only in the local database (`npm run db:reset`).

## Live events

`GET /api/events` keeps one open connection per user. The client opens it with `fetch` so the token travels in the header, not in the URL. If the connection drops, it reconnects on its own and reloads the data.

| Event | Who receives it | When |
|---|---|---|
| `trip.updated` | The trip's customer and driver | Accept, status change, cancel, release, or expiry |
| `trip.location` | Customer | Each new driver position (at most every 4 s) |
| `job.available` | All drivers | New request or released job |
| `job.removed` | All drivers | Someone accepted it, or it was cancelled or expired |
| `trip.rated` | Driver | The customer rated them |

## Edge cases covered

- Two drivers accept at the same time: only one wins, and the other sees "Another driver accepted that job first".
- Price tampered with in the browser: rejected with `PRICE_CHANGED`, and the real quote is returned.
- The route changes between the quote and the request: the customer sees the new price and confirms again.
- Same pickup and drop-off, trips over 100 miles, invalid coordinates, or no road route: rejected.
- A request no driver accepts within 30 minutes closes on its own (`REQUEST_TIMEOUT_MINUTES`) and the customer is notified. Requests older than one day are treated as demo data and left alone.
- The driver loses signal: after 60 s the customer sees "signal lost · last seen X ago".
- The driver denies location permission: they see a warning that the customer cannot see them.
- The customer cancels after a driver is assigned: the driver is notified instantly and is free again.
- The driver cannot complete the job: they release it and the trip goes back to the job board with the wait timer restarted.
- Nobody can cancel after pickup, because the items are already in the vehicle.
- A vehicle on an active job cannot be turned off.
- Rating before delivery, rating twice, or rating outside 1–5 is rejected.
- A driver cannot see the details of a trip that is not theirs, unless it is an open request (without other drivers' locations).
- An invalid token signs the user out.

## Supabase migration (applied November 25, 2026)

`database/realtime-trip-lifecycle.sql` was run **once** in the Supabase SQL Editor. It allows:

- `accepted → requested` and `en_route → requested`, so a driver can release a job
- `en_route → cancelled`, so a customer can cancel while the driver is on the way

On a database without the migration, those two actions return a clear 409 message. `schema.sql` already includes these changes for new installs.

## Verification (November 25, 2026)

- `npm test` in `server`: 26/26.
- `npm run build` in `client`: builds.
- End-to-end test against the API with Supabase, including the migration and simulated payment: 55/55.
- Manual browser test: quote, request, live acceptance, truck moving on the map, delivery, rating, simulated receipt, live job board, and mobile view.
- Test data (`e2e-*@wehaul.test` users with their trips, vehicles, and ratings) was deleted afterwards.

## Known limitations

- Live events work with a single server instance. Several instances would need a shared channel (Supabase Realtime or Redis).
- The ETA uses straight-line distance × 1.3 at 25 mph, not real traffic.
- Payment is simulated: there is no payment gateway and no declined payments.
- Driver location depends on the browser staying open. A native app would keep it running in the background.

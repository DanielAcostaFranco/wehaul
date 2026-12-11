# WeHaul

WeHaul is a full-stack hauling platform that connects customers who need to move large items with local drivers who have suitable vehicles.

## Project structure

```text
WeHaul/
├── client/                 # React frontend
│   ├── public/              # Static frontend files
│   └── src/
│       ├── assets/          # Images and visual assets
│       ├── components/      # Reusable UI components
│       ├── pages/           # Customer, driver, auth, and trip pages
│       ├── services/        # API request functions
│       ├── styles/          # Global styles and design tokens
│       ├── App.jsx          # Frontend route/layout entry point
│       └── main.jsx         # React entry point
├── server/                 # Node.js/Express backend
│   └── src/
│       ├── config/          # Supabase and environment configuration
│       ├── controllers/     # Request handlers
│       ├── middleware/      # Authentication and error middleware
│       ├── routes/          # API route definitions
│       ├── services/        # Database and business logic
│       ├── app.js           # Express app configuration
│       └── server.js        # Server startup file
├── database/               # Database schema and sample data
├── docs/                   # ERD, requirements, and project documentation
├── .env.example            # Environment variable template
└── wehaul-wireframes.html  # Interactive wireframe prototype
```

## Planned API flow

```text
React client → Express API → Supabase PostgreSQL database
```

## Authentication API

The server provides the following authentication endpoints:

```text
POST /api/auth/register   Create a customer or driver account
POST /api/auth/login      Verify credentials and return a JWT
GET  /api/auth/me         Return the authenticated JWT identity
POST /api/auth/google     Sign in or sign up with a Google ID token
GET  /api/auth/config     Public auth settings (Google client ID, SMS mode)
POST /api/auth/phone/start  Text a 6-digit code to a US mobile number
POST /api/auth/phone/check  Confirm the code; marks the phone verified
POST /api/auth/password/forgot  Email a one-time password reset link (same answer for any email)
POST /api/auth/password/reset   Set a new password with the link and sign in
POST /api/auth/email/send       Resend the email confirmation link (signed in)
POST /api/auth/email/verify     Confirm the email with the link
```

Protected requests use this header:

```text
Authorization: Bearer <jwt>
```

## Trip API

```text
POST  /api/trips/quote               Server-side route and upfront prices for every vehicle
POST  /api/trips                     Customer requests a trip (price recalculated on the server)
GET   /api/trips                     Your trips
GET   /api/trips/:id                 Trip with driver, vehicle, history, and rating
GET   /api/trips/available           Open job board (drivers)
POST  /api/trips/:id/accept          Driver accepts with a matching vehicle
PATCH /api/trips/:id/status          Driver advances accepted → en_route → picked_up → delivered
PATCH /api/trips/:id/location        Driver live GPS position
POST  /api/trips/:id/cancel          Customer cancels / driver releases the job (before pickup)
POST  /api/trips/:id/rating          Customer rates the driver after delivery
GET   /api/trips/vehicles            Driver fleet
POST  /api/trips/vehicles            Driver adds a vehicle
PATCH /api/trips/vehicles/:id        Driver edits a vehicle or turns it on or off
DELETE /api/trips/vehicles/:id       Driver deletes a vehicle
GET   /api/events                    Live updates (Server-Sent Events)
GET   /api/geo/search                Address search / autocomplete (US)
GET   /api/geo/reverse               Address for a map point
GET   /api/geo/config                Map tile URL and attribution
GET   /api/driver/profile            Driver onboarding status, area, online state, vehicles
POST  /api/driver/onboarding         Driver sign-up: phone, area, vehicle, license, consents
PATCH /api/driver/status             Driver goes online / offline
```

Deployment (Vercel + Render): see `docs/deploy.md`.

New drivers complete an Uber-style onboarding (phone, city and pickup radius, vehicle, license, consents) before they can see or accept jobs, and only get jobs while online and inside their area. One-time migrations: `database/driver-onboarding.sql` and `database/phone-verification.sql`.

Drivers verify their phone with a 6-digit text code (10-minute expiry, 5 tries, 30-second resend wait, 5 codes an hour). Without Twilio settings the API runs in demo mode and the app shows the code as a simulated text; with `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN` and `TWILIO_VERIFY_SERVICE_SID` it sends real SMS through Twilio Verify.

See `docs/real-time-trips.md` for pricing, live events, edge cases, and the one-time `database/realtime-trip-lifecycle.sql` migration.

## Local development (separate from production)

Development uses its own Supabase running on your computer, so testing never touches the live site's data.

1. Install and open [Docker Desktop](https://www.docker.com/products/docker-desktop/).
2. In the project root: `npm install`, then `npm run db:start`. The first start downloads the database images (a few minutes).
3. `npm run db:status` prints the local **API URL** (`http://127.0.0.1:54321`) and the local **service_role key**. Put them in `server/.env` as `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` (these local values are the same on every computer and are not secret).
4. Start the API (`npm run dev` in `server/`) and the client (`npm run dev` in `client/`).

- `npm run db:reset` rebuilds the local database from `supabase/migrations/` and loads the demo data in `supabase/seed.sql` (demo password `Demo1234!`, local only).
- Local Studio (a database browser): http://127.0.0.1:54323
- `npm run db:stop` when you are done.
- Schema changes: add a new file in `supabase/migrations/`, run `npm run db:reset` to test it, then run the same SQL once in the production Supabase SQL editor.
- Safety: the API refuses to start on a laptop if `SUPABASE_URL` points at a remote database. Only Render (or `ALLOW_REMOTE_DB=true` set on purpose) can use production.
- SMS codes are simulated locally (no Twilio settings), so any phone number works.
- Maps: without Geoapify keys, address search uses public OpenStreetMap and routes use the OSRM demo server (fine for development only).
- Emails (password reset, confirmation) are not sent locally: the links are printed in the API console and shown in the app.

## Testing on a phone

1. Connect the phone to the same Wi-Fi as the laptop, with no VPN in between.
2. Start the API (`npm run dev` in `server/`) and the client (`npm run dev` in `client/`).
3. On the phone, open the `Network` address Vite prints, for example `https://10.244.98.75:5173`.
4. The certificate is self-signed for local development, so the browser warns once. Choose Advanced → Proceed (Chrome) or Show Details → visit this website (Safari).
5. Allow location when asked. Phones only share GPS with HTTPS pages, which is why the dev server uses HTTPS.

The phone only talks to the Vite dev server, which forwards `/api` to the API on the laptop. The API itself stays bound to localhost.

Before starting the server, add a private `JWT_SECRET` value to `server/.env`. Never expose that value in the frontend or commit the `.env` file.

## Development order

1. Connect the Express server to Supabase.
2. Create the health-check and trip routes.
3. Display Supabase data in React.
4. Add authentication.
5. Add customer and driver workflows.


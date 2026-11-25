# Work Report — Week 12

**Project:** WeHaul  
**Period:** November 23–29, 2026  
**Planned effort:** 9 hours  
**Calendar topic:** Stretch integration research  
**Status:** Plan for the week

## Goal

Prepare WeHaul for a limited public pilot by finishing the research and prototype for trip-flow notifications and addressing launch risks that do not depend on payments. Payment integration is out of scope this week.

## Status at the start of the week

- The core flow lets a customer request a trip, a driver accept it and advance its status, and a customer cancel a request before a driver accepts it.
- Trip tracking includes statuses and the driver's location.
- A limit of one active trip per customer account and one active job per driver was added. The rule is enforced in the API, the interface, and a Supabase trigger.
- Server tests pass (10) and the client builds for production.
- The demo accounts still have old active trips; they must be cleaned up or replaced with fresh data before a full demo.
- The driver flow depends on vehicles assigned in the database; a new driver cannot yet register a vehicle from the app.

## Work plan (9 hours)

| Activity | Hours | Deliverable |
|---|---:|---|
| Review the statuses and events that should notify the customer and the driver | 1.5 | Table of events, recipients, and content |
| Prototype in-app notifications for status changes | 2.5 | Visible, consistent notices during the trip |
| Test the full flow with clean test accounts and trips | 2 | Evidence of request, acceptance, tracking, delivery, and allowed cancellation |
| Close priority technical gaps for a pilot | 2 | Selected validations and controls from the launch list |
| Update documentation and prepare the demo | 1 | This report updated with results and open items |
| **Total** | **9** | |

## Acceptance criteria

1. A customer gets a visible update when the driver accepts the trip and whenever its status changes.
2. The app does not let a customer request, or a driver accept, another trip while they have an active one; the database also rejects simultaneous attempts.
3. A clean test run goes through `requested → accepted → en_route → picked_up → delivered`; cancellation works while the trip has no driver.
4. Test, build, and manual-test results are recorded, along with any reproducible blockers.
5. The documentation clearly separates what is prototyped from what is production-ready.

## Out of scope

- Real charges, Stripe, and refund handling.
- Public launch or production deployment.
- Promising ETAs, availability, or service coverage without operational validation.

## Risks and pending decisions

- **High:** review production security: restricted CORS, secrets, Supabase access/RLS, HTTPS, and abuse protection.
- **High:** define driver onboarding and review, vehicle registration, geographic coverage, support, and privacy/terms policies.
- **Medium:** external notifications (push, SMS, or email) require choosing a provider; this week starts with the in-app prototype.
- **Medium:** the existing demo data has several active trips per account; it will not be changed automatically, to preserve history.
- **Medium:** the quote must be validated on the server, and the served area must be limited before accepting real customers.

## Expected outcome

A verifiable demo of the trip cycle with clear updates for the customer and the driver, plus a concrete list of the blockers that prevent opening the pilot. Finishing this week does not mean WeHaul is production-ready.

## Results log

Recorded November 25, 2026. Hours worked were not tracked in this log.

**Delivered**

- **Notifications (criterion 1):** live in-app notices for acceptance, every status change, cancellation, driver release, request expiry, and new jobs, delivered over Server-Sent Events. External notifications (push/SMS/email) are still not built.
- **One active trip (criterion 2):** still enforced in the API, the interface, and the database trigger; simultaneous accepts were tested and only one driver wins.
- **Full flow (criterion 3):** tested with clean accounts end to end: `requested → accepted → en_route → picked_up → delivered`, plus cancellation and driver release.
- **Launch gaps closed:** the quote and price are now calculated and validated on the server; trips are limited to 100 miles; drivers can register vehicles in the app; CORS can be restricted with `CORS_ORIGIN`; requests expire after 30 minutes without a driver.
- **Simulated payment:** demo card or cash, charged on delivery, with a cancellation fee once the driver is en route and 80% driver earnings. No real money moves.
- **Demo data:** cleaned with `npm run demo:reset -- --apply` (9 trips cancelled, 1 completed, nothing deleted). This replaces the earlier decision not to change demo data.

**Test results (criterion 4)**

- Server unit tests: 26/26.
- Client production build: passes.
- End-to-end API test against Supabase: 55/55.
- Manual browser test of the customer and driver flows, including mobile.

**Still open (criterion 5)**

- Prototype, not production: production security review (RLS, secrets, HTTPS, rate limiting), driver onboarding and review, service area, support, and privacy/terms policies.
- External notifications need a provider.
- Live events work with one server instance only.

See `docs/real-time-trips.md` for details.

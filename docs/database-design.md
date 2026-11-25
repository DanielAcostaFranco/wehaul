# WeHaul Database Design

The database is designed for PostgreSQL and is compatible with Supabase. The Node/Express API will handle authentication with bcrypt and JWT, while PostgreSQL stores users, vehicles, trips, delivery status history, and ratings.

## Entity relationship diagram

```mermaid
erDiagram
    USERS ||--o{ VEHICLES : owns
    USERS ||--o{ TRIPS : requests
    USERS ||--o{ TRIPS : drives
    VEHICLES ||--o{ TRIPS : assigned_to
    TRIPS ||--o{ TRIP_STATUS_HISTORY : records
    USERS ||--o{ TRIP_STATUS_HISTORY : changes
    TRIPS ||--o| RATINGS : receives
    USERS ||--o{ RATINGS : writes
    USERS ||--o{ RATINGS : receives

    USERS {
        uuid id PK
        varchar full_name
        varchar email UK
        text password_hash
        user_role role
        boolean is_active
    }
    VEHICLES {
        uuid id PK
        uuid driver_id FK
        vehicle_type type
        varchar make_model
        boolean is_active
    }
    TRIPS {
        uuid id PK
        uuid customer_id FK
        uuid driver_id FK
        uuid vehicle_id FK
        vehicle_type vehicle_type
        trip_status status
        numeric estimated_price
        numeric total_price
        payment_status payment_status
        payment_method payment_method
        text cancellation_reason
    }
    TRIP_STATUS_HISTORY {
        uuid id PK
        uuid trip_id FK
        trip_status status
        uuid changed_by FK
        timestamptz created_at
    }
    RATINGS {
        uuid id PK
        uuid trip_id FK UK
        uuid customer_id FK
        uuid driver_id FK
        integer score
        text comment
    }
```

## Status workflow

```text
requested -> accepted -> en_route -> picked_up -> delivered
requested -> cancelled
accepted  -> cancelled
```

The database trigger rejects invalid transitions and records every valid status change in `trip_status_history`.

## Files

- `database/schema.sql`: tables, constraints, indexes, triggers, and the status helper function.
- `database/seed.sql`: demo records for local development and edge-case testing.

## Seeded edge cases

- Pending request with no driver.
- Accepted, en-route, and picked-up trips.
- Delivered trips with ratings.
- Failed payment.
- Customer cancellation.
- Driver cancellation with a refund.
- Inactive customer.
- Driver without a vehicle.
- Active and inactive vehicles.
- All three supported vehicle types.

Payment is simulated with `payment_status`, `payment_method`, `payment_reference`, `paid_at`, and `refunded_at`. No real card data is stored.

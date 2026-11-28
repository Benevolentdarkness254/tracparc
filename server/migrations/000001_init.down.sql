
DROP VIEW IF EXISTS parcel_status;
DROP TABLE IF EXISTS loyalty_entries, loyalty_accounts, complaints,
    notifications, custody_events, bookings, parcels,
    price_rates, crew_members, vehicles, routes, depots,
    refresh_tokens, users, roles, saccos CASCADE;
DROP FUNCTION IF EXISTS app_tenant();
DROP FUNCTION IF EXISTS custody_events_no_mutate();
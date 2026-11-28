# Packet S08: Notifications inbox
Exemplars: client/app/(app)/parcels/[code].tsx (read-heavy), client/src/features/parcels/useParcel.ts
Contract: GET /v1/my/notifications?limit=&before= → 200 {"notifications":[{"id","parcel_code",
"channel","delivery_status","parcel_status","last_event","message","created_at","last_attempt_at"}]}
newest first; delivery_status pending|sent|failed; last_attempt_at nullable; empty array never null.
Pagination: pass smallest id of current page as before. 400s: {"error":"limit must be 1..100"} /
{"error":"before must be a notification id"}. (api.md §4, route #26)

## Goal
In-app inbox of the caller's parcel alerts; tap a row → parcel detail (or public track if not owned).

## Files to create/change
- client/app/(app)/notifications.tsx
- client/src/features/notifications/useNotifications.ts
- client/src/features/notifications/__tests__/notifications-screen.test.tsx (RNTL + jest.mock endpoints — clone the exemplar A test; NO MSW)

## Data
useNotifications(): TanStack useInfiniteQuery, key ["notifications"], endpoints.getNotifications({limit,before});
getNextPageParam = smallest id of last page; refetch on foreground.

## UI
Screen + FlashList rows: message (primary), parcel_code + StatusChip(parcel_status), delivery_status
icon (sent/pending/failed), relative created_at; EmptyState; ErrorState retry; "Load older" via
infinite query; row onPress → /parcels/{parcel_code}. Tokens only.

## Acceptance
tsc clean; jest notifications green; engine tests green; testIDs inbox-list, inbox-row-{id},
inbox-retry, inbox-load-older; a11y labels on rows + retry.

## Out of scope
No unread badges/state (v1 has none); no SMS sending; no push/FCM; no delete/clear actions.

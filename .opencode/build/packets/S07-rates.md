# Packet S07: Rates screen
Exemplars: client/app/(app)/parcels/[code].tsx (read-heavy), client/src/features/parcels/useParcel.ts
Contract: GET /v1/rates → 200 {"rates":[{"destination","size_class","fee"}]} (api.md §4)

## Goal
Read-only price table for staff; no delete UI ever (config rows are retired, never deleted).

## Files to create/change
- client/app/(app)/rates.tsx
- client/src/features/rates/useRates.ts
- client/src/features/rates/__tests__/rates-screen.test.tsx (RNTL + jest.mock endpoints — clone the exemplar A test; NO MSW)

## Data
useRates(): TanStack Query, key ["rates"], endpoints.getRates(); refetch on foreground.

## UI
Screen + FlashList of rate rows (destination, size chip, "KES 450"); EmptyState when none;
ErrorState with retry; OfflineBanner handled by shell. Tokens only.

## Acceptance
tsc clean; jest rates green; engine tests green; testIDs rates-list, rate-row-{i}, rates-retry;
labels on retry button.

## Out of scope
No rate editing/retiring UI (manager config comes later); no navigation changes.

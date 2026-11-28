# Packet S09: Loyalty / rewards
Exemplars: client/app/(app)/parcels/[code].tsx (read-heavy), client/src/features/parcels/useParcel.ts
Contract: GET /v1/my/loyalty → 200 {"points","tier","discount_pct","delivered_parcels_90d",
"window_days":90,"points_per_delivery":10,"entries":[{"delta","reason","created_at"}],
"next_tier":{"tier","min_parcels","parcels_to_go"}} (next_tier omitted at top tier). (api.md §7)

## Goal
Customer rewards view: points, current tier + discount, progress to next tier, points ledger.

## Files to create/change
- client/app/(app)/loyalty.tsx
- client/src/features/loyalty/useLoyalty.ts
- client/src/features/loyalty/__tests__/loyalty-screen.test.tsx (RNTL + jest.mock endpoints — clone the exemplar A test; NO MSW)

## Data
useLoyalty(): TanStack Query, key ["loyalty"], endpoints.getMyLoyalty(); refetch on foreground.

## UI
Screen: points card (points + tier chip + "X% discount"), progress bar to next_tier
(delivered_parcels_90d / min_parcels, "N parcels to go"; hide at top tier), FlashList ledger
(+10 "parcel delivered: TP-…", created_at); EmptyState ledger; ErrorState retry. Tokens only.
Display-only: no weight anywhere (tiers count delivered parcels, not kg).

## Acceptance
tsc clean; jest loyalty green; engine tests green; testIDs loyalty-points, loyalty-progress,
loyalty-ledger, loyalty-retry; a11y labels on retry + progress bar.

## Out of scope
No tier editing (manager CRM screen is separate); no redemption/spend UI; no weight display.

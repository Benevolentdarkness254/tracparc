# Packet S12: Analytics (ops + observer, read-only)
Exemplars: client/app/(app)/rates.tsx (FlashList/loading/error), client/src/features/rates/useRates.ts + test, client/src/components/Card.tsx + DataTable.tsx.

## Files to create (exact paths)
- client/src/features/analytics/useAnalytics.ts — useQuery(['analytics']) → endpoints.getAnalytics.
- client/app/(app)/analytics.tsx — tile grid (parcels_total, parcels_7d, charges_7d_kes, payment_confirmed_rate, open_complaints) as Cards; breakdown sections via DataTable: complaints_by_status, complaints_by_issue, tier_distribution; DataRows for avg_resolution_hours, repeat_customer_rate; volume_by_destination as FlashList/DataTable. testIDs analytics-screen, analytics-tile-{key}, analytics-breakdown-{key}, analytics-volume, analytics-loading, analytics-retry.
- client/src/features/analytics/__tests__/analytics.test.tsx — RNTL+jest.mock endpoints, 2 tests: tiles+breakdowns render, error+retry.

## Contract (api.md §8)
getAnalytics() → {tiles:{parcels_total,parcels_7d,charges_7d_kes,payment_confirmed_rate,open_complaints}, complaints_by_status:Record<string,number>, complaints_by_issue:Record<string,number>, avg_resolution_hours:number, repeat_customer_rate:number, tier_distribution:Record<string,number>, volume_by_destination:[{destination,parcels}]}. Ops + observer roles; others 403 (gate with useAuthStore, show forbidden state).

## UI
Read-only — no mutation controls anywhere. Format charges as KES, rates as %. Tokens only, useTheme() colors. testIDs + a11y.

## Acceptance
tsc clean; jest analytics green; no write controls; role gate present.

## Out of scope
No date-range filter (v1); no charts library (use the DataTable/Card primitives).
# Packet S13: Loss report (owner/ops full custody evidence)
Exemplars: client/app/(app)/parcels/[code].tsx (Screen+Card+DataRow+Timeline), client/src/features/parcels/useParcel.ts + test.

## Files to create (exact paths)
- client/src/features/loss/useLossReport.ts — useQuery(['loss-report',code]) → endpoints.getLossReport(code), enabled when code non-empty.
- client/app/(app)/loss-report/[code].tsx — evidence compile: parcel DataRows (code, sender/recipient names+phones, route origin→destination, created_at); booking Card if present (size_class, charge, payment_confirmed_at); full custody timeline via Timeline component mapping entries {event_type, actor_name, actor_role, captured_at} (NOTE: unlike the public projection, this INCLUDES actor identity — that is the point of the loss report); footer Text "Source: immutable custody log" + generated_at. LoadingState/ErrorState. testIDs loss-report-screen, loss-parcel, loss-booking, loss-timeline, loss-source, loss-loading, loss-retry.
- client/src/features/loss/__tests__/loss-report.test.tsx — RNTL+jest.mock endpoints, 2 tests: renders actor names + source line; error+retry.

## Contract (api.md §6)
getLossReport(code) → {parcel:{code,sender_name,sender_phone,recipient_name,recipient_phone,route:{origin,destination},created_at}, booking?:{size_class,charge,payment_confirmed_at?}, timeline:[{event_type,actor_id,actor_name,actor_role,captured_at,received_at,payload}], generated_at, source}. Owner (sender/recipient) or ops only; non-entitled 404.

## UI
Tokens only, useTheme() colors. Include actor identity. testIDs + a11y.

## Acceptance
tsc clean; jest loss-report green; actor names appear (evidence completeness).

## Out of scope
No printing/sharing yet (expo-print/expo-sharing installed but wire in a later polish packet).
# Packet S11: CRM (customer lookup + tier config — ops only)
Exemplars: client/app/(app)/rates.tsx (FlashList + config list), client/app/(app)/loyalty.tsx (ProgressBar/tier display), client/src/features/rates/useRates.ts + test.

## Files to create (exact paths)
- client/src/features/crm/useCrm.ts — useCrmCustomer(phone) (['crm-customer',phone] → endpoints.getCrmCustomer, enabled when phone valid); useCrmTiers() (['crm-tiers'] → endpoints.getCrmTiers).
- client/app/(app)/crm/index.tsx — ops-only gate (useAuthStore role): phone FormField + search button → router.push('/crm/customers/[phone]?phone=...'); link to /crm/tiers; testIDs crm-home, crm-phone-input, crm-search, crm-tiers-link, crm-forbidden.
- client/app/(app)/crm/customers/[phone].tsx — customer profile: DataRows name/phone/role/total parcels/delivered_90d/points/tier; recent parcels FlashList; testIDs crm-customer, crm-customer-name, crm-customer-stats, crm-customer-recent.
- client/app/(app)/crm/tiers.tsx — tier config: FlashList of tiers (tier, min_parcels, discount_pct) from getCrmTiers; editable min_parcels/discount_pct FormFields per tier; Save → endpoints.putCrmTiers(all 3 tiers, whole-ladder replacement — server rejects partial with 400); show window_days + points_per_delivery; testIDs crm-tiers-screen, crm-tier-row-{i}, crm-tier-min-{i}, crm-tier-discount-{i}, crm-tier-save, crm-tiers-snackbar.
- client/src/features/crm/__tests__/crm.test.tsx — RNTL+jest.mock endpoints, 3 tests: customer profile renders, tiers list renders, save calls putCrmTiers with 3 tiers.

## Contract (api.md §7)
getCrmCustomer(phone) → {customer:{user_id,name,phone,role}, parcels:{total,delivered_90d,recent:[{code,status,created_at}]}, loyalty:{points,tier,entries}}. getCrmTiers() → {tiers:[{tier,min_parcels,discount_pct}],window_days,points_per_delivery}. putCrmTiers(tiers) → same shape (requires ALL of standard/silver/gold; 400 on partial/dup). All ops-only; other roles 403.

## UI
Ops-only: non-ops roles see a forbidden state (EmptyState/ErrorState "Ops managers only"). Tokens only, useTheme() colors. testIDs + a11y.

## Acceptance
tsc clean; jest crm green; whole-ladder PUT sends exactly 3 tiers; role gate tested.

## Out of scope
No loyalty account editing; no discount application UI.
// CRM reads over the ops-only endpoints; no custody/outbox involvement.
import { useQuery } from '@tanstack/react-query';
import { endpoints } from '../../lib/api/endpoints';

// Mirrors the JWT claim: CRM is ops-only, other roles get a 403.
export const CRM_OPS_ROLE = 'parcel_ops_manager';

// Same E.164 rule as registration: + then 7–15 digits.
const E164 = /^\+[1-9]\d{6,14}$/;

export function isValidPhone(phone: string): boolean {
  return E164.test(phone.trim());
}

export function crmCustomerKey(phone: string) {
  return ['crm-customer', phone] as const;
}

export function useCrmCustomer(phone: string) {
  return useQuery({
    queryKey: crmCustomerKey(phone),
    queryFn: () => endpoints.getCrmCustomer(phone),
    enabled: isValidPhone(phone),
    refetchOnWindowFocus: true,
  });
}

export function crmTiersKey() {
  return ['crm-tiers'] as const;
}

// `enabled` lets a non-ops screen skip the request instead of awaiting a 403.
export function useCrmTiers(enabled = true) {
  return useQuery({
    queryKey: crmTiersKey(),
    queryFn: () => endpoints.getCrmTiers(),
    enabled,
    refetchOnWindowFocus: true,
  });
}

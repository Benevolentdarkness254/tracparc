// Packet S11 — CRM reads. These are plain TanStack Query reads over the ops-only
// endpoints (api.md §7): no custody/outbox involvement. A customer lookup stays
// disabled until the phone is a valid E.164 number so we never fire a bad path.
import { useQuery } from '@tanstack/react-query';
import { endpoints } from '../../lib/api/endpoints';

// Role is mirrored from the JWT claims in authStore. CRM is ops-only; any other
// role would get a 403 from the server, so screens show a forbidden state first.
export const CRM_OPS_ROLE = 'parcel_ops_manager';

// Same E.164 rule used by parcel registration: + then 7–15 digits.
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

// `enabled` lets the screen skip the request entirely for non-ops roles rather
// than relying on a 403 from the server.
export function useCrmTiers(enabled = true) {
  return useQuery({
    queryKey: crmTiersKey(),
    queryFn: () => endpoints.getCrmTiers(),
    enabled,
    refetchOnWindowFocus: true,
  });
}

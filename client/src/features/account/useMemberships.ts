// Memberships (D17): a customer may hold several SACCOs, staff exactly one,
// tech_admin none (platform-wide).
import { useQuery } from '@tanstack/react-query';
import { getMyMemberships, type MembershipsResponse } from '../../lib/api/auth';

export function useMemberships() {
  return useQuery<MembershipsResponse>({
    queryKey: ['my-memberships'],
    queryFn: getMyMemberships,
    staleTime: 60_000,
  });
}

// Where the signed-in person belongs (D17): the SACCOs they hold an active
// membership in, and whether they are TracPrac platform staff. A customer may
// belong to several SACCOs; a staff role belongs to exactly one; the tech
// admin belongs to none and works across the platform.
import { useQuery } from '@tanstack/react-query';
import { getMyMemberships, type MembershipsResponse } from '../../lib/api/auth';

export function useMemberships() {
  return useQuery<MembershipsResponse>({
    queryKey: ['my-memberships'],
    queryFn: getMyMemberships,
    staleTime: 60_000,
  });
}

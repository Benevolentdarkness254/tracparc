// Packet S13 — loss report read hook. Owner/ops-only full custody evidence:
// unlike the public tracking projection, this endpoint returns actor identity.
// Read-heavy TanStack Query over GET /v1/parcels/:code/loss-report (api.md §6).
// No custody/outbox involvement — this is a pure read.
import { useQuery } from '@tanstack/react-query';
import { endpoints } from '../../lib/api/endpoints';

export function lossReportKey(code: string) {
  return ['loss-report', code] as const;
}

export function useLossReport(code: string) {
  return useQuery({
    queryKey: lossReportKey(code),
    queryFn: () => endpoints.getLossReport(code),
    enabled: Boolean(code),
  });
}

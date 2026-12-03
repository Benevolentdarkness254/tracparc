// Full custody evidence (actor identity), owner/ops only — the public
// projection strips identity. Pure read.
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

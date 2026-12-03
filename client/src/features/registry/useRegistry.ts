// Registry administration reads; config rows are retired via retired_at, never
// deleted, so these hooks only observe.
import { useQuery } from '@tanstack/react-query';
import { endpoints } from '../../lib/api/endpoints';

export function useConfigState() {
  return useQuery({
    queryKey: ['config-state'],
    queryFn: () => endpoints.getConfigState(),
    refetchOnWindowFocus: true,
  });
}

export function useConflicts() {
  return useQuery({
    queryKey: ['config-conflicts'],
    queryFn: () => endpoints.getConfigConflicts(),
    refetchOnWindowFocus: true,
  });
}

export function useImportReports() {
  return useQuery({
    queryKey: ['import-reports'],
    queryFn: () => endpoints.getImportReports(),
    refetchOnWindowFocus: true,
  });
}

export function useRegistryDomain(domain: string, enabled: boolean) {
  return useQuery({
    queryKey: ['registry', domain],
    queryFn: () => endpoints.getConfigDomain(domain),
    enabled,
  });
}

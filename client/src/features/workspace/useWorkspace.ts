// Working tenant (D22): one SACCO per session, chosen on the SERVER against the
// person so it survives a refresh and a fresh sign-in.
import { useMutation, useQuery } from '@tanstack/react-query';
import { getPlatformSaccos, switchWorkspace } from '../../lib/api/auth';

// Platform scope only: the server refuses this list to anybody else, so no
// tenant directory leaks into a screen that may not show it.
export function useWorkspaceSaccos(enabled = true) {
  return useQuery({
    queryKey: ['platform-saccos'],
    queryFn: getPlatformSaccos,
    enabled,
  });
}

// Mints a fresh token naming the new working tenant; the query cache is reset
// with it so no screen keeps the previous tenant's rows.
export function useSwitchWorkspace() {
  return useMutation({
    mutationFn: (saccoId: number) => switchWorkspace(saccoId),
  });
}

// People administration (D24) — the roster and the reversible actions on it.
// One module so the list and the three mutations invalidate each other: a
// retire that does not refresh the roster reads as a failure to the user.
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  listPeople,
  reinstatePerson,
  retirePerson,
  setPersonBlocked,
  type PeopleFilters,
} from '../../lib/api/people';

export function usePeople(filters: PeopleFilters = {}) {
  return useQuery({
    queryKey: [
      'people',
      filters.saccoId ?? 'own',
      filters.role ?? '',
      filters.status ?? '',
      filters.q ?? '',
    ],
    queryFn: () => listPeople(filters),
  });
}

// A roster change can also change the counts the SACCO directory shows and the
// invitation list (an accepted invitation is how a staff member arrived), so
// both are invalidated alongside the roster itself.
function useRosterInvalidation() {
  const queryClient = useQueryClient();
  return () => {
    void queryClient.invalidateQueries({ queryKey: ['people'] });
    void queryClient.invalidateQueries({ queryKey: ['staff-invitations'] });
    void queryClient.invalidateQueries({ queryKey: ['platform-saccos'] });
  };
}

export function useRetirePerson() {
  const invalidate = useRosterInvalidation();
  return useMutation({
    mutationFn: (input: { userId: number; saccoId?: number; note?: string }) =>
      retirePerson(input.userId, input.saccoId, input.note),
    onSuccess: invalidate,
  });
}

export function useReinstatePerson() {
  const invalidate = useRosterInvalidation();
  return useMutation({
    mutationFn: (input: { userId: number; saccoId?: number; note?: string }) =>
      reinstatePerson(input.userId, input.saccoId, input.note),
    onSuccess: invalidate,
  });
}

export function useSetPersonBlocked() {
  const invalidate = useRosterInvalidation();
  return useMutation({
    mutationFn: (input: {
      userId: number;
      blocked: boolean;
      saccoId?: number;
      note?: string;
    }) => setPersonBlocked(input.userId, input.blocked, input.saccoId, input.note),
    onSuccess: invalidate,
  });
}

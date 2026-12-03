// Onboarding reads and writes (D18, D19), split by who may call them.
//
// The public hooks back the signed-out screens (the SACCO directory, signup,
// invitation acceptance); the staff hooks back the ops manager's and tech
// admin's onboarding workspace. Keeping them in one module is deliberate: the
// role gate is a property of the ROUTE, and having every onboarding query in
// one place makes it obvious which ones are anonymous.
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  acceptInvitation,
  createStaffInvitation,
  getOnboardingLink,
  getPublicSacco,
  getSaccoProfile,
  joinSacco,
  listPublicSaccos,
  listStaffInvitations,
  putSaccoProfile,
  requestInvitationOtp,
  retireStaff,
  revokeStaffInvitation,
  signupCustomer,
} from '../../lib/api/onboarding';

// ---------- public ----------

export function usePublicSaccos() {
  return useQuery({
    queryKey: ['public-saccos'],
    queryFn: listPublicSaccos,
    // The directory changes only when a SACCO edits its profile; a minute of
    // staleness is invisible to a visitor choosing a SACCO.
    staleTime: 60_000,
  });
}

export function usePublicSacco(slug: string) {
  return useQuery({
    queryKey: ['public-sacco', slug],
    queryFn: () => getPublicSacco(slug),
    enabled: slug.length > 0,
    staleTime: 60_000,
  });
}

export function useSignupCustomer() {
  return useMutation({ mutationFn: signupCustomer });
}

export function useJoinSacco() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: joinSacco,
    // The account screen draws the person's SACCOs from this list.
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['my-memberships'] });
    },
  });
}

export function useInvitationOtp() {
  return useMutation({ mutationFn: requestInvitationOtp });
}

export function useAcceptInvitation() {
  return useMutation({
    mutationFn: ({ token, code }: { token: string; code: string }) => acceptInvitation(token, code),
  });
}

// ---------- staff administration ----------

// A platform session may name any SACCO; a tenant session's list is its own.
export function useStaffInvitations(saccoId?: number) {
  return useQuery({
    queryKey: ['staff-invitations', saccoId ?? 'own'],
    queryFn: () => listStaffInvitations(saccoId),
  });
}

export function useCreateInvitation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: createStaffInvitation,
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['staff-invitations'] });
    },
  });
}

export function useRevokeInvitation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, saccoId }: { id: number; saccoId?: number }) => revokeStaffInvitation(id, saccoId),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['staff-invitations'] });
    },
  });
}

export function useRetireStaff() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ userId, saccoId }: { userId: number; saccoId?: number }) => retireStaff(userId, saccoId),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['staff-invitations'] });
    },
  });
}

export function useSaccoProfile(saccoId?: number) {
  return useQuery({
    queryKey: ['sacco-profile', saccoId ?? 'own'],
    queryFn: () => getSaccoProfile(saccoId),
  });
}

export function usePutSaccoProfile() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: putSaccoProfile,
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['sacco-profile'] });
      // The public profile is what a visitor reads: refresh it too.
      void queryClient.invalidateQueries({ queryKey: ['public-saccos'] });
    },
  });
}

export function useOnboardingLink(saccoId?: number) {
  return useQuery({
    queryKey: ['onboarding-link', saccoId ?? 'own'],
    queryFn: () => getOnboardingLink(saccoId),
    staleTime: 5 * 60_000,
  });
}
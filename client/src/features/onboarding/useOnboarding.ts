// Onboarding reads/writes (D18, D19): public hooks for the signed-out screens,
// staff hooks for the admin workspace. The role gate is a property of the route.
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
  onboardSacco,
  putSaccoProfile,
  requestInvitationOtp,
  retireStaff,
  revokeStaffInvitation,
  signupCustomer,
} from '../../lib/api/onboarding';

export function usePublicSaccos() {
  return useQuery({
    queryKey: ['public-saccos'],
    queryFn: listPublicSaccos,
    // The directory only changes when a SACCO edits its profile.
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
      void queryClient.invalidateQueries({ queryKey: ['public-saccos'] });
    },
  });
}

// Onboarding creates a tenant, so the directory and the invitation list are
// both stale.
export function useOnboardSacco() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: onboardSacco,
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['platform-saccos'] });
      void queryClient.invalidateQueries({ queryKey: ['staff-invitations'] });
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
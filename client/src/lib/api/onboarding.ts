// Public customer onboarding and invitation-only staff onboarding (D18, D19).
//
// Two different doors, deliberately kept apart:
//
//   * a CUSTOMER proves the phone is theirs and joins — no invitation, and the
//     door can only ever mint the `customer` role (src/lib/api/auth.ts owns the
//     token adoption);
//   * a SACCO ROLE is operational authority, so it is granted by an ops manager
//     or TracPrac's tech admin and accepted with a one-time token plus an OTP.
//
// The public calls (directory, signup, invitation OTP/accept) are the only ones
// a signed-out visitor may make; everything else is staff-gated server-side.
import { api } from './client';
import { adoptTokens, type TokenPair } from './auth';

// One SACCO's published face. `contact_phone` is "" when unset, never null.
export interface PublicSacco {
  id: number;
  name: string;
  slug: string;
  tagline: string;
  contact_phone: string;
  public_signup: boolean;
}

export interface SignupResult extends TokenPair {
  scope: string;
  sacco_id: number;
  role: string;
  // false when the phone already belonged to that SACCO: the existing role is
  // returned untouched, so signup never demotes a staff member.
  created: boolean;
}

export interface JoinResult {
  sacco_id: number;
  role: string;
  created: boolean;
}

export type InvitationStatus = 'pending' | 'accepted' | 'revoked' | 'expired';

export interface StaffInvitation {
  id: number;
  phone: string;
  name: string;
  role: string;
  created_at: string;
  expires_at: string;
  accepted_at?: string | null;
  revoked_at?: string | null;
  // The person the accepted invitation created; present only once accepted,
  // and what "retire" addresses.
  user_id?: number;
  status: InvitationStatus;
}

export interface CreatedInvitation {
  id: number;
  sacco_id: number;
  phone: string;
  name: string;
  role: string;
  expires_at: string;
  // Shown ONCE, at creation: only the hash is stored server-side.
  token: string;
  accept_path: string;
}

export interface SaccoProfile {
  id: number;
  name: string;
  slug: string;
  tagline: string;
  contact_phone: string;
  public_signup: boolean;
}

export interface OnboardingLink {
  sacco_id: number;
  name: string;
  slug: string;
  path: string;
  public_signup: boolean;
}

export interface InvitationOtpReceipt {
  status: string;
  // A masked hint ("+2547…678"): the full number stays server-side.
  phone_hint: string;
  sacco_name: string;
  role: string;
}

export interface AcceptResult extends TokenPair {
  scope: string;
  sacco_id: number;
  role: string;
  created: boolean;
}

// ---------- public (no identity) ----------

export async function listPublicSaccos(): Promise<PublicSacco[]> {
  const { data } = await api.get<{ saccos: PublicSacco[] }>('/v1/saccos');
  return data.saccos;
}

export async function getPublicSacco(slug: string): Promise<PublicSacco> {
  const { data } = await api.get<PublicSacco>(`/v1/saccos/${encodeURIComponent(slug)}`);
  return data;
}

// Create the person and their customer belonging, then adopt the session the
// server minted. A new customer has no password yet, so the caller routes to
// /set-password while the JWT's fresh `suv` still allows it.
export async function signupCustomer(input: {
  phone: string;
  code: string;
  name: string;
  sacco_id: number;
  consent_version?: string;
}): Promise<SignupResult> {
  const { data } = await api.post<SignupResult>('/v1/auth/signup/verify', input);
  await adoptTokens(data);
  return data;
}

// ---------- customer (network session) ----------

export async function joinSacco(saccoId: number): Promise<JoinResult> {
  const { data } = await api.post<JoinResult>('/v1/my/join-sacco', { sacco_id: saccoId });
  return data;
}

// ---------- staff administration (ops manager / platform) ----------

export async function listStaffInvitations(saccoId?: number): Promise<StaffInvitation[]> {
  const { data } = await api.get<{ invitations: StaffInvitation[] }>('/v1/admin/staff/invitations', {
    params: saccoId ? { sacco_id: saccoId } : undefined,
  });
  return data.invitations;
}

export async function createStaffInvitation(input: {
  phone: string;
  name: string;
  role: string;
  sacco_id?: number;
}): Promise<CreatedInvitation> {
  const { data } = await api.post<CreatedInvitation>('/v1/admin/staff/invitations', input);
  return data;
}

export async function revokeStaffInvitation(id: number, saccoId?: number): Promise<void> {
  await api.post(`/v1/admin/staff/invitations/${id}/revoke`, saccoId ? { sacco_id: saccoId } : {});
}

// Ends the belonging, never the person (D2, D17): the custody log keeps
// resolving the actor who handled the parcel.
export async function retireStaff(userId: number, saccoId?: number): Promise<void> {
  await api.post(`/v1/admin/staff/retire/${userId}`, saccoId ? { sacco_id: saccoId } : {});
}

export async function getSaccoProfile(saccoId?: number): Promise<SaccoProfile> {
  const { data } = await api.get<SaccoProfile>('/v1/admin/sacco/profile', {
    params: saccoId ? { sacco_id: saccoId } : undefined,
  });
  return data;
}

// The slug is NOT editable: it is printed on QR codes and published links.
export async function putSaccoProfile(input: {
  name: string;
  tagline: string;
  contact_phone: string;
  public_signup: boolean;
  sacco_id?: number;
}): Promise<SaccoProfile> {
  const { data } = await api.put<SaccoProfile>('/v1/admin/sacco/profile', input);
  return data;
}

export async function getOnboardingLink(saccoId?: number): Promise<OnboardingLink> {
  const { data } = await api.get<OnboardingLink>('/v1/admin/sacco/onboarding-link', {
    params: saccoId ? { sacco_id: saccoId } : undefined,
  });
  return data;
}

// ---------- invitation acceptance (no identity) ----------

export async function requestInvitationOtp(token: string): Promise<InvitationOtpReceipt> {
  const { data } = await api.post<InvitationOtpReceipt>('/v1/auth/staff/otp', { token });
  return data;
}

export async function acceptInvitation(token: string, code: string): Promise<AcceptResult> {
  const { data } = await api.post<AcceptResult>('/v1/auth/staff/accept', { token, code });
  await adoptTokens(data);
  return data;
}
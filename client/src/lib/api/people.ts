// People administration (D24): the roster of everyone who belongs to a SACCO,
// and the reversible actions on them.
//
// Nothing here deletes. A belonging is RETIRED and restored, and a sign-in
// block is a separate, TracPrac-staff-only move — the custody log must keep
// resolving its actors, so a person is never erased (D2/D19).
import { api } from './client';

export interface PersonEvent {
  action: 'retired' | 'reinstated' | 'blocked' | 'unblocked';
  actor_id: number;
  actor_name: string;
  at: string;
  note?: string;
}

export interface Person {
  user_id: number;
  name: string;
  phone: string;
  role: string;
  status: string;
  source: string;
  onboarding_channel: string;
  joined_at: string;
  retired_at: string | null;
  blocked: boolean;
  last_event: PersonEvent | null;
}

export interface PeopleResponse {
  sacco_id: number;
  people: Person[];
  active_count: number;
  ops_manager_count: number;
  // False for a SACCO's own operations manager: signing a person out of EVERY
  // SACCO is a platform act, so the buttons that do it must not render.
  can_block_sign_in: boolean;
}

export interface PeopleFilters {
  saccoId?: number;
  role?: string;
  status?: string;
  q?: string;
}

export async function listPeople(filters: PeopleFilters = {}): Promise<PeopleResponse> {
  const params: Record<string, string | number> = {};
  if (filters.saccoId) params.sacco_id = filters.saccoId;
  if (filters.role) params.role = filters.role;
  if (filters.status) params.status = filters.status;
  if (filters.q) params.q = filters.q;
  const { data } = await api.get<PeopleResponse>('/v1/admin/people', { params });
  return data;
}

export interface PersonActionResult {
  user_id: number;
  role?: string;
  retired?: boolean;
  blocked?: boolean;
}

function actionBody(saccoId?: number, note?: string): Record<string, unknown> {
  const body: Record<string, unknown> = {};
  if (saccoId) body.sacco_id = saccoId;
  if (note) body.note = note;
  return body;
}

// Ends the belonging in this SACCO. The person and their history stay.
export async function retirePerson(
  userId: number,
  saccoId?: number,
  note?: string,
): Promise<PersonActionResult> {
  const { data } = await api.post<PersonActionResult>(
    `/v1/admin/staff/retire/${userId}`,
    actionBody(saccoId, note),
  );
  return data;
}

// The undo for a retirement. TracPrac staff also get the sign-in block lifted.
export async function reinstatePerson(
  userId: number,
  saccoId?: number,
  note?: string,
): Promise<PersonActionResult> {
  const { data } = await api.post<PersonActionResult>(
    `/v1/admin/people/${userId}/reinstate`,
    actionBody(saccoId, note),
  );
  return data;
}

export async function setPersonBlocked(
  userId: number,
  blocked: boolean,
  saccoId?: number,
  note?: string,
): Promise<PersonActionResult> {
  const { data } = await api.post<PersonActionResult>(
    `/v1/admin/people/${userId}/${blocked ? 'block' : 'unblock'}`,
    actionBody(saccoId, note),
  );
  return data;
}

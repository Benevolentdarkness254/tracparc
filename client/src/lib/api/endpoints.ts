// Typed REST surface for the TracPrac client. One function per route so screens
// never touch axios directly; response shapes mirror docs/technical/api.md v0.2.
// Auth (OTP/verify/refresh) lives in ./auth.ts; custody/position writes are
// performed by the outbox engines via ./sync/syncService.ts (never here).
import { api } from './client';
import type { SaccoBranding } from '../../theme/branding';

export interface ParcelTimelineEntry {
  event_type: string;
  actor_id?: number;
  at?: string;
}
export interface ParcelDetail {
  id: number;
  code: string;
  status: string;
  last_event: string;
  timeline: ParcelTimelineEntry[];
}
export interface MyParcel {
  id: number;
  code: string;
  my_role: 'sender' | 'recipient' | 'staff';
  // The other party of the parcel: the recipient for a parcel the customer
  // sent, the sender for one sent to them. A customer is often both sides of
  // the courier, so the name is what tells the two groups apart. The phone
  // is deliberately not echoed back.
  other_name?: string;
  origin?: string;
  destination?: string;
  status: string;
  last_event: string;
  created_at: string;
}
// The signed-in user's own account details. The session token carries only the
// id, the SACCO and the role (the phone is deliberately not a token claim),
// so the name and phone are read from the server for the account screen and
// the avatar.
export interface MyProfile {
  user_id: number;
  name: string;
  phone: string;
  role: string;
  sacco_id: number;
  // Which world the session acts in (D17): tenant / network / platform.
  scope: string;
}

// A technical issue report ("the app is broken", "sync is stuck", "the data is
// wrong"). It is NOT a custody record: it never enters the parcel event log,
// it is append-only, and the technical administrators read it.
export interface IssueReportInput {
  category: 'bug' | 'network' | 'data' | 'other';
  subject: string;
  details: string;
  app_version?: string;
  device?: string;
}

export interface IssueReportReceipt {
  id: number;
  created_at: string;
}

// One issue report as the technical team reads it. The queue is read-only:
// there is no update and no delete, because a report is an append-only log of
// what a user said was wrong.
export interface IssueReportRow {
  id: number;
  category: 'bug' | 'network' | 'data' | 'other';
  subject: string;
  details: string;
  app_version?: string | null;
  device?: string | null;
  created_at: string;
  user_id: number;
  reporter_name?: string | null;
}

// A parcel in a staff-scoped list: the depot counter queue or the crew's
// on-board load (server decides which one the caller may see).
export interface StaffParcel {
  id: number;
  code: string;
  status: string;
  last_event: string;
  last_event_at?: string | null;
  created_at: string;
  vehicle_id?: number | null;
}
// A crew member of the tenant and the vehicle they drive. The assignment is
// retired (not deleted) when the crew member moves to another vehicle.
export interface CrewAssignment {
  user_id: number;
  name: string;
  phone: string;
  vehicle_id: number | null;
  plate: string | null;
  assigned_at: string | null;
}
// What is physically on a vehicle right now, derived from the custody log.
export interface VehicleManifestParcel {
  id: number;
  code: string;
  last_handoff_depot?: string | null;
  last_handoff_at?: string | null;
}
export interface PublicTrack {
  code: string;
  status: string;
  last_event: string;
  last_event_at?: string;
  timeline: Array<{ event_type: string; at?: string }>;
}
export interface Position {
  lat: number;
  lon: number;
  recorded_at: string;
}
export interface TrackingState {
  milestones: string[];
  index: number;
  label: string;
  last_handoff_depot?: string;
  vehicle_id?: number;
  gps?: Position;
  gps_stale: boolean;
  location_source: 'milestone+gps' | 'milestone' | 'gps' | 'none';
}
export interface Tracking {
  code: string;
  tracking: TrackingState;
}
export interface Rate {
  destination: string;
  size_class: string;
  fee: number;
}
export interface AppNotification {
  id: number;
  parcel_code: string;
  channel: string;
  delivery_status: 'pending' | 'sent' | 'failed';
  parcel_status: string;
  last_event: string;
  message: string;
  created_at: string;
  last_attempt_at?: string | null;
}
export interface Complaint {
  id: number;
  ticket: string;
  parcel_code: string;
  issue_type: string;
  description: string;
  status: 'open' | 'assigned' | 'responded' | 'closed';
  response?: string | null;
  resolution?: string | null;
  raised_by_name?: string;
  raised_by_phone?: string;
  assigned_to?: number | null;
  assigned_to_name?: string | null;
  created_at: string;
  updated_at: string;
  closed_at?: string | null;
}
// A depot handler a complaint can be delegated to (ops picker).
export interface ComplaintAssignee {
  id: number;
  name: string;
}
export interface LoyaltyEntry {
  delta: number;
  reason: string;
  created_at: string;
}
export interface LoyaltyAccount {
  sacco_id: number;
  sacco_name: string;
  points: number;
  tier: string;
  discount_pct: number;
  delivered_parcels_90d: number;
  entries: LoyaltyEntry[];
  next_tier?: { tier: string; min_parcels: number; parcels_to_go: number };
}
export interface Loyalty {
  points: number;
  tier: string;
  discount_pct: number;
  delivered_parcels_90d: number;
  window_days: number;
  points_per_delivery: number;
  entries: LoyaltyEntry[];
  next_tier?: { tier: string; min_parcels: number; parcels_to_go: number };
  // A customer can belong to several SACCOs (D17), and each keeps its own
  // rewards ledger. The flat fields above are the primary account's (the one
  // with the most points); this is the per-SACCO breakdown.
  accounts: LoyaltyAccount[];
}
export interface CrmTier {
  tier: string;
  min_parcels: number;
  discount_pct: number;
}
export interface CrmCustomer {
  customer: { user_id: number; name: string; phone: string; role: string };
  parcels: {
    total: number;
    delivered_90d: number;
    recent: Array<{ code: string; status: string; created_at: string }>;
  };
  loyalty: { points: number; tier: string; entries: LoyaltyEntry[] };
}
export interface Analytics {
  tiles: {
    parcels_total: number;
    parcels_7d: number;
    charges_7d_kes: number;
    payment_confirmed_rate: number;
    open_complaints: number;
  };
  complaints_by_status: Record<string, number>;
  complaints_by_issue: Record<string, number>;
  avg_resolution_hours: number;
  repeat_customer_rate: number;
  tier_distribution: Record<string, number>;
  volume_by_destination: Array<{ destination: string; parcels: number }>;
}
export interface LossReport {
  parcel: {
    code: string;
    sender_name: string;
    sender_phone: string;
    recipient_name: string;
    recipient_phone: string;
    route: { origin: string; destination: string };
    created_at: string;
  };
  booking?: { size_class: string; charge: number; payment_confirmed_at?: string };
  timeline: Array<{
    event_type: string;
    actor_id: number;
    actor_name: string;
    actor_role: string;
    captured_at: string;
    received_at: string;
    payload: unknown;
  }>;
  generated_at: string;
  source: string;
}

// Reference-data registry (ANCHOR §13 module ii). A Row is a map because the
// server's generic mirror exposes each domain's own columns; pickers read the
// stable keys id / name / plate / origin / destination / phone.
export type RegistryRow = Record<string, string>;
export interface RegistryMirror {
  domain: string;
  rows: RegistryRow[];
}
export interface ConfigStateRow {
  domain: string;
  mode: 'api' | 'file' | 'manual';
  last_import_at?: string | null;
  stale_after_secs: number;
  stale: boolean;
}
export interface ImportConflict {
  key: string;
  // The server sends the two colliding rows as objects (the whole row, so the
  // reviewer can see exactly what differs) — not as strings.
  existing: Record<string, string>;
  incoming: Record<string, string>;
  reason: string;
}
export interface ConflictQueueEntry {
  domain: string;
  conflicts: ImportConflict[];
}
export interface ImportOutcome {
  domain: string;
  source: string;
  outcome: 'dry_run' | 'applied' | 'conflict' | 'failed';
  result: { new: RegistryRow[]; updated: RegistryRow[]; conflict: RegistryRow[]; unchanged: number };
  counts: Record<string, number>;
  digest: string;
  conflicts?: ImportConflict[];
}
export interface ImportReportRow {
  id: number;
  sacco_id: number;
  domain: string;
  source: string;
  file_name: string;
  file_sha256: string;
  outcome: string;
  counts: Record<string, number>;
  notes?: string | null;
  actor_id: number;
  created_at: string;
}

export const endpoints = {
  // staff view (includes actor_id; requires auth)
  getParcel: (code: string) => api.get<ParcelDetail>(`/v1/parcels/${code}`).then((r) => r.data),
  getMyParcels: () => api.get<{ parcels: MyParcel[] }>('/v1/my/parcels').then((r) => r.data.parcels),
  getMyParcel: (code: string) => api.get<PublicTrack>(`/v1/my/parcels/${code}`).then((r) => r.data),
  // The caller's own account details — the avatar and the account screen.
  getMyProfile: () => api.get<MyProfile>('/v1/my/profile').then((r) => r.data),
  // Technical issue reporting: any signed-in user can raise one, the
  // technical administrators read them.
  postIssueReport: (input: IssueReportInput) =>
    api.post<IssueReportReceipt>('/v1/issue-reports', input).then((r) => r.data),
  // The technical queue: every issue report the tenant's users filed, newest
  // first. Only a tech admin and the parcel ops manager may read it — the
  // server answers 403 for everyone else, so the client must not ask.
  getIssueReports: () =>
    api.get<{ reports: IssueReportRow[] }>('/v1/admin/issue-reports').then((r) => r.data.reports),
  // Staff-scoped lists (ANCHOR §8). The crew sees what is on their vehicle,
  // the depot sees what is waiting at the counter — neither sees the whole
  // SACCO, which is what GET /v1/my/parcels widens to for the counter staff.
  getVehicleParcels: () =>
    api.get<{ vehicle_id: number | null; parcels: StaffParcel[] }>('/v1/vehicle/parcels').then((r) => r.data),
  getDepotParcels: () => api.get<{ parcels: StaffParcel[] }>('/v1/depot/parcels').then((r) => r.data.parcels),
  // Depot roster ↔ vehicle assignments. The server scopes the roster to the
  // tenant's vehicle_crew members and refuses a vehicle that is unknown or
  // retired. Unassigning retires the active assignment; it never deletes it.
  getCrewAssignments: () =>
    api.get<{ assignments: CrewAssignment[] }>('/v1/crew-assignments').then((r) => r.data.assignments),
  assignCrewToVehicle: (userId: number, vehicleId: number | null) =>
    api
      .post<{ assignment: CrewAssignment }>('/v1/crew-assignments', { user_id: userId, vehicle_id: vehicleId })
      .then((r) => r.data.assignment),
  // The parcels currently on a vehicle, derived from the custody log.
  getVehicleManifest: (vehicleId: number) =>
    api
      .get<{ vehicle_id: number; parcels: VehicleManifestParcel[] }>(`/v1/vehicles/${vehicleId}/manifest`)
      .then((r) => r.data),
  getRates: () => api.get<{ rates: Rate[] }>('/v1/rates').then((r) => r.data.rates),
  // public (no auth)
  track: (code: string) => api.get<PublicTrack>(`/v1/track/${code}`).then((r) => r.data),
  trackDetail: (code: string) => api.get<Tracking>(`/v1/track/${code}/tracking`).then((r) => r.data),
  getTracking: (code: string) => api.get<Tracking>(`/v1/parcels/${code}/tracking`).then((r) => r.data),
  // notifications inbox (route #26)
  getNotifications: (opts?: { limit?: number; before?: number }) =>
    api
      .get<{ notifications: AppNotification[] }>('/v1/my/notifications', { params: opts })
      .then((r) => r.data.notifications),
  // complaints
  raiseComplaint: (input: { parcel_code: string; issue_type: string; description?: string }) =>
    api.post<{ id: number; ticket: string; parcel_code: string; issue_type: string; status: string; created_at: string }>('/v1/complaints', input).then((r) => r.data),
  getMyComplaints: () => api.get<{ complaints: Complaint[] }>('/v1/my/complaints').then((r) => r.data.complaints),
  getMyComplaint: (id: number) => api.get<{ complaint: Complaint }>(`/v1/my/complaints/${id}`).then((r) => r.data.complaint),
  getComplaints: (status?: string) => api.get<{ complaints: Complaint[] }>('/v1/complaints', { params: status ? { status } : {} }).then((r) => r.data.complaints),
  // Staff-side read of one ticket. The "my" endpoint only serves the raiser,
  // so ops/depot read through the ops endpoint (server scopes it by role).
  getComplaint: (id: number) => api.get<{ complaint: Complaint }>(`/v1/complaints/${id}`).then((r) => r.data.complaint),
  // Depot handlers a ticket can be delegated to (ops only).
  getComplaintAssignees: () => api.get<{ assignees: ComplaintAssignee[] }>('/v1/complaints/assignees').then((r) => r.data.assignees),
  patchComplaint: (id: number, input: { action: 'assign' | 'respond' | 'close'; assigned_to?: number; response?: string; resolution?: string }) =>
    api.patch<{ id: number; ticket: string; status: string }>(`/v1/complaints/${id}`, input).then((r) => r.data),
  // loss report
  getLossReport: (code: string) => api.get<LossReport>(`/v1/parcels/${code}/loss-report`).then((r) => r.data),
  // loyalty / CRM
  getMyLoyalty: () => api.get<Loyalty>('/v1/my/loyalty').then((r) => r.data),
  getCrmCustomer: (phone: string) => api.get<CrmCustomer>(`/v1/crm/customers/${encodeURIComponent(phone)}`).then((r) => r.data),
  getCrmTiers: () => api.get<{ tiers: CrmTier[]; window_days: number; points_per_delivery: number }>('/v1/crm/tiers').then((r) => r.data),
  putCrmTiers: (tiers: CrmTier[]) => api.put<{ tiers: CrmTier[]; window_days: number; points_per_delivery: number }>('/v1/crm/tiers', { tiers }).then((r) => r.data),
  getAnalytics: () => api.get<Analytics>('/v1/analytics').then((r) => r.data),
  // parcel registration (write, not via outbox — creates the parcel + registered event server-side)
  // A customer who belongs to more than one SACCO must name the one the
  // parcel is filed under (D17); a staff session always writes its own.
  registerParcel: (input: { route_id: number; sender_name: string; sender_phone: string; recipient_name: string; recipient_phone: string; sacco_id?: number }) =>
    api.post<{ id: number; code: string }>('/v1/parcels', input).then((r) => r.data),
  // reference-data registry: active mirrors for pickers (all authenticated roles).
  // A customer names the SACCO because a network token has no tenant claim
  // (D17); staff omit it and read their own tenant.
  getRoutes: (saccoId?: number) =>
    api
      .get<RegistryMirror>('/v1/routes', { params: saccoId ? { sacco_id: saccoId } : undefined })
      .then((r) => r.data.rows),
  getVehicles: () => api.get<RegistryMirror>('/v1/vehicles').then((r) => r.data.rows),
  getDepots: () => api.get<RegistryMirror>('/v1/depots').then((r) => r.data.rows),
  getStaff: () => api.get<RegistryMirror>('/v1/staff').then((r) => r.data.rows),
  // registry admin (tech_admin / parcel_ops_manager)
  getConfigDomain: (domain: string) => api.get<RegistryMirror>(`/v1/config/${domain}`).then((r) => r.data.rows),
  // Manual entry of reference data (ANCHOR D1): submit the full active grid.
  // The server validates completeness and upserts in one transaction; rows are
  // never deleted or retired here. No write-back to the SACCO system.
  putConfig: (domain: string, rows: RegistryRow[]) =>
    api.put<{ domain: string; updated: number }>(`/v1/config/${domain}`, { rows }).then((r) => r.data),
  // "Delete" is retire, never a hard DELETE (D2): custody events reference
  // config rows, so the physical history must survive. Rates retire a whole
  // destination (all three sizes) to keep the D1 completeness grid intact.
  retireConfig: (domain: string, rows: RegistryRow[]) =>
    api.post<{ domain: string; retired: number }>(`/v1/config/${domain}/retire`, { rows }).then((r) => r.data),
  getConfigState: () => api.get<{ domains: ConfigStateRow[] }>('/v1/config/state').then((r) => r.data.domains),
  // Per-SACCO branding (D9): logo + brand colours; empty fields = default theme.
  getBranding: () => api.get<SaccoBranding>('/v1/config/branding').then((r) => r.data),
  putBranding: (payload: SaccoBranding) => api.put<{ saved: boolean }>('/v1/config/branding', payload).then((r) => r.data),
  retireBranding: () => api.post<{ retired: boolean }>('/v1/config/branding/retire').then((r) => r.data),
  getConfigConflicts: () => api.get<{ conflicts: ConflictQueueEntry[] }>('/v1/config/conflicts').then((r) => r.data.conflicts),
  getImportReports: (limit = 50) => api.get<{ reports: ImportReportRow[] }>('/v1/admin/import/reports', { params: { limit } }).then((r) => r.data.reports),
  postImport: (domain: string, source: 'api' | 'file', dryRun: boolean) =>
    api.post<ImportOutcome>(`/v1/admin/import/${domain}`, null, { params: { source, dry_run: dryRun ? '1' : '0' } }).then((r) => r.data),
};

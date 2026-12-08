// Typed REST surface: one function per route. Custody/position writes go through
// the outbox (sync/syncService.ts), never here.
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
  // The other party's name; their phone is deliberately not echoed back.
  other_name?: string;
  origin?: string;
  destination?: string;
  status: string;
  last_event: string;
  created_at: string;
}
// The token carries only id/SACCO/role, so name and phone come from the server.
export interface MyProfile {
  user_id: number;
  name: string;
  phone: string;
  role: string;
  sacco_id: number;
  // Which world the session acts in (D17): tenant / network / platform.
  scope: string;
}

// A technical issue report — append-only, never part of the parcel event log.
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

// Issue report as the technical team reads it; the queue is read-only (no update/delete).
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

// A parcel in a staff-scoped list; the server decides depot counter vs on-board load.
export interface StaffParcel {
  id: number;
  code: string;
  status: string;
  last_event: string;
  last_event_at?: string | null;
  created_at: string;
  vehicle_id?: number | null;
}
// Assignment is retired (not deleted) when the crew member moves vehicle.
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
  // Per-SACCO breakdown (D17); the flat fields above are the primary account's.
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

// Reference-data registry (ANCHOR §13 ii): a map, since each domain has its own columns.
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
  // The server sends the colliding rows as whole objects, not strings.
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

// Depot handler locations: depot lat/lon for map pins and explicit
// depot→handler assignments. Ops manager / tech_admin only (server 403s).
export interface DepotLocation {
  depot_id: number;
  name: string;
  latitude: number | null;
  longitude: number | null;
}
export interface DepotHandlerAssignment {
  assignment_id: number;
  handler_user_id: number;
  handler_name: string;
  handler_phone: string;
  depot_id: number;
  depot_name: string;
  latitude: number | null;
  longitude: number | null;
  assigned_at: string | null;
  retired_at: string | null;
  status: string;
}

export const endpoints = {
  getParcel: (code: string) => api.get<ParcelDetail>(`/v1/parcels/${code}`).then((r) => r.data),
  getMyParcels: () => api.get<{ parcels: MyParcel[] }>('/v1/my/parcels').then((r) => r.data.parcels),
  getMyParcel: (code: string) => api.get<PublicTrack>(`/v1/my/parcels/${code}`).then((r) => r.data),
  getMyProfile: () => api.get<MyProfile>('/v1/my/profile').then((r) => r.data),
  postIssueReport: (input: IssueReportInput) =>
    api.post<IssueReportReceipt>('/v1/issue-reports', input).then((r) => r.data),
  // Tech admin and parcel ops manager only; the server answers 403 for everyone else.
  getIssueReports: () =>
    api.get<{ reports: IssueReportRow[] }>('/v1/admin/issue-reports').then((r) => r.data.reports),
  // Staff-scoped (ANCHOR §8): crew see their vehicle, depot its counter; neither sees the SACCO.
  getVehicleParcels: () =>
    api.get<{ vehicle_id: number | null; parcels: StaffParcel[] }>('/v1/vehicle/parcels').then((r) => r.data),
  getDepotParcels: () => api.get<{ parcels: StaffParcel[] }>('/v1/depot/parcels').then((r) => r.data.parcels),
  // Unassigning retires the active assignment; it never deletes it.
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
  getNotifications: (opts?: { limit?: number; before?: number }) =>
    api
      .get<{ notifications: AppNotification[] }>('/v1/my/notifications', { params: opts })
      .then((r) => r.data.notifications),
  raiseComplaint: (input: { parcel_code: string; issue_type: string; description?: string }) =>
    api.post<{ id: number; ticket: string; parcel_code: string; issue_type: string; status: string; created_at: string }>('/v1/complaints', input).then((r) => r.data),
  getMyComplaints: () => api.get<{ complaints: Complaint[] }>('/v1/my/complaints').then((r) => r.data.complaints),
  getMyComplaint: (id: number) => api.get<{ complaint: Complaint }>(`/v1/my/complaints/${id}`).then((r) => r.data.complaint),
  getComplaints: (status?: string) => api.get<{ complaints: Complaint[] }>('/v1/complaints', { params: status ? { status } : {} }).then((r) => r.data.complaints),
  // Staff-side read; the "my" endpoint only serves the raiser.
  getComplaint: (id: number) => api.get<{ complaint: Complaint }>(`/v1/complaints/${id}`).then((r) => r.data.complaint),
  getComplaintAssignees: () => api.get<{ assignees: ComplaintAssignee[] }>('/v1/complaints/assignees').then((r) => r.data.assignees),
  patchComplaint: (id: number, input: { action: 'assign' | 'respond' | 'close'; assigned_to?: number; response?: string; resolution?: string }) =>
    api.patch<{ id: number; ticket: string; status: string }>(`/v1/complaints/${id}`, input).then((r) => r.data),
  getLossReport: (code: string) => api.get<LossReport>(`/v1/parcels/${code}/loss-report`).then((r) => r.data),
  getMyLoyalty: () => api.get<Loyalty>('/v1/my/loyalty').then((r) => r.data),
  getCrmCustomer: (phone: string) => api.get<CrmCustomer>(`/v1/crm/customers/${encodeURIComponent(phone)}`).then((r) => r.data),
  getCrmTiers: () => api.get<{ tiers: CrmTier[]; window_days: number; points_per_delivery: number }>('/v1/crm/tiers').then((r) => r.data),
  putCrmTiers: (tiers: CrmTier[]) => api.put<{ tiers: CrmTier[]; window_days: number; points_per_delivery: number }>('/v1/crm/tiers', { tiers }).then((r) => r.data),
  getAnalytics: () => api.get<Analytics>('/v1/analytics').then((r) => r.data),
  // Not via outbox: the server creates the parcel + registered event.
  // A network-scoped customer must name the SACCO (D17); staff use their own tenant.
  registerParcel: (input: { route_id: number; sender_name: string; sender_phone: string; recipient_name: string; recipient_phone: string; sacco_id?: number }) =>
    api.post<{ id: number; code: string }>('/v1/parcels', input).then((r) => r.data),
  // A customer names the SACCO (network token has no tenant claim, D17); staff read their own.
  getRoutes: (saccoId?: number) =>
    api
      .get<RegistryMirror>('/v1/routes', { params: saccoId ? { sacco_id: saccoId } : undefined })
      .then((r) => r.data.rows),
  getVehicles: () => api.get<RegistryMirror>('/v1/vehicles').then((r) => r.data.rows),
  getDepots: () => api.get<RegistryMirror>('/v1/depots').then((r) => r.data.rows),
  getStaff: () => api.get<RegistryMirror>('/v1/staff').then((r) => r.data.rows),
  // registry admin (tech_admin / parcel_ops_manager)
  getConfigDomain: (domain: string) => api.get<RegistryMirror>(`/v1/config/${domain}`).then((r) => r.data.rows),
  // The server validates the full active grid and upserts in one transaction; no write-back.
  putConfig: (domain: string, rows: RegistryRow[]) =>
    api.put<{ domain: string; updated: number }>(`/v1/config/${domain}`, { rows }).then((r) => r.data),
  // "Delete" is retire, never a hard DELETE (D2): custody events reference config
  // rows. Rates retire a whole destination to keep the D1 completeness grid.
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

export const depotEndpoints = {
  getDepotLocation: (depotId: number) =>
    api.get<DepotLocation>(`/v1/admin/depots/${depotId}/location`).then((r) => r.data),
  setDepotLocation: (depotId: number, latitude: number, longitude: number, note?: string) =>
    api
      .put<DepotLocation>(`/v1/admin/depots/${depotId}/location`, {
        latitude,
        longitude,
        note: note ?? '',
      })
      .then((r) => r.data),
  getDepotHandlerAssignments: () =>
    api
      .get<{ sacco_id: number; assignments: DepotHandlerAssignment[] }>(
        '/v1/admin/depot-handler-assignments',
      )
      .then((r) => r.data),
  assignDepotHandler: (handlerUserId: number, depotId: number, note?: string) =>
    api
      .post<{ assignment: DepotHandlerAssignment }>('/v1/admin/depot-handler-assignments', {
        handler_user_id: handlerUserId,
        depot_id: depotId,
        note: note ?? '',
      })
      .then((r) => r.data.assignment),
  retireDepotHandlerAssignment: (assignmentId: number) =>
    api
      .post<{ assignment: DepotHandlerAssignment }>(
        `/v1/admin/depot-handler-assignments/${assignmentId}/retire`,
      )
      .then((r) => r.data.assignment),
  reinstateDepotHandlerAssignment: (assignmentId: number) =>
    api
      .post<{ assignment: DepotHandlerAssignment }>(
        `/v1/admin/depot-handler-assignments/${assignmentId}/reinstate`,
      )
      .then((r) => r.data.assignment),
};

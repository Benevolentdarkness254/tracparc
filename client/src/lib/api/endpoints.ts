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
  status: string;
  last_event: string;
  created_at: string;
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
  assigned_to?: number | null;
  assigned_to_name?: string | null;
  created_at: string;
  updated_at: string;
  closed_at?: string | null;
}
export interface LoyaltyEntry {
  delta: number;
  reason: string;
  created_at: string;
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
  existing: string;
  incoming: string;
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
  registerParcel: (input: { route_id: number; sender_name: string; sender_phone: string; recipient_name: string; recipient_phone: string }) =>
    api.post<{ id: number; code: string }>('/v1/parcels', input).then((r) => r.data),
  // reference-data registry: active mirrors for pickers (all authenticated roles)
  getRoutes: () => api.get<RegistryMirror>('/v1/routes').then((r) => r.data.rows),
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

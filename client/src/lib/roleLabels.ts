// Human names for roles in one place: the greeting hero, account screen and support
// report all show them, and a role is an API identifier while a label is a trade name.

export const ROLE_LABELS: Record<string, string> = {
  customer: 'Customer',
  // Legacy pre-D17 claims: sender/recipient are per parcel, so both read "Customer".
  sender: 'Customer',
  recipient: 'Customer',
  depot_handler: 'Depot handler',
  vehicle_crew: 'Vehicle crew',
  parcel_ops_manager: 'Operations manager',
  observer: 'Observer',
  tech_admin: 'Administrator',
};

export function roleLabel(role?: string | null): string {
  if (!role) return 'Signed out';
  return ROLE_LABELS[role] ?? role;
}

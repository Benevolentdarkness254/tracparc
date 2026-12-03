// Role labels — the human name of a role, in one place.
//
// The greeting hero, the account screen and the support report all show who
// the user is. A role is an identifier in the API and a trade in the product,
// so the wording lives here rather than being repeated per screen.

export const ROLE_LABELS: Record<string, string> = {
  customer: 'Customer',
  // Legacy pre-D17 claims: one person sends and receives, so both read as
  // "Customer" — the sender/recipient distinction is per parcel, not per user.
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

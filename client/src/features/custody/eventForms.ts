// Declarative field config for one-action custody capture forms. Flash builder
// clones any entry to make a dedicated screen; the generic [code].tsx screen
// renders these dynamically. Payload keys match the server's event contracts.
export interface FieldSpec {
  key: string;
  label: string;
  placeholder?: string;
  numeric?: boolean;
  required?: boolean;
}
export interface EventFormSpec {
  type: string;
  label: string;
  fields: FieldSpec[];
}

export const EVENT_FORMS: EventFormSpec[] = [
  {
    type: 'price_confirmed',
    label: 'Confirm price',
    fields: [
      { key: 'size_class', label: 'Size class', placeholder: 'small / medium / large', required: true },
      { key: 'charge', label: 'Charge (KES)', numeric: true, required: true },
    ],
  },
  { type: 'payment_confirmed', label: 'Confirm payment', fields: [] },
  { type: 'id_issued', label: 'Issue ID', fields: [] },
  {
    type: 'dispatched',
    label: 'Dispatch',
    fields: [
      { key: 'vehicle_id', label: 'Vehicle ID', numeric: true, required: true },
      { key: 'depot', label: 'Origin depot', required: true },
    ],
  },
  { type: 'in_transit', label: 'In transit', fields: [{ key: 'depot', label: 'Depot / stage', required: true }] },
  { type: 'arrived', label: 'Arrived', fields: [{ key: 'depot', label: 'Depot', required: true }] },
  { type: 'released', label: 'Release', fields: [{ key: 'release_code', label: 'Release code', required: true }] },
];

export function formFor(type: string): EventFormSpec | undefined {
  return EVENT_FORMS.find((form) => form.type === type);
}

// Which roles may originate each event. This mirrors the server's role matrix
// (server/internal/custody/ingest.go): the capture form must not offer an
// event the API will refuse, and a crew member must not be shown the depot
// counter's forms (price, payment, ID, release).
//
// `dispatched` is the depot counter's hand-over to the vehicle: the parcel
// physically changes hands there, so only the depot may record it. The crew
// records the journey instead (in_transit, arrived).
export const EVENT_ROLES: Record<string, string[]> = {
  price_confirmed: ['depot_handler', 'parcel_ops_manager'],
  payment_confirmed: ['depot_handler', 'parcel_ops_manager'],
  id_issued: ['depot_handler', 'parcel_ops_manager'],
  dispatched: ['depot_handler'],
  in_transit: ['vehicle_crew'],
  arrived: ['depot_handler', 'vehicle_crew'],
  released: ['depot_handler', 'parcel_ops_manager'],
};

// The forms a role may originate. An unknown role keeps every form: the
// server is the real gate, and the identity may still be loading.
export function formsForRole(role?: string): EventFormSpec[] {
  if (!role) return EVENT_FORMS;
  return EVENT_FORMS.filter((form) => EVENT_ROLES[form.type]?.includes(role));
}

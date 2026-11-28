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

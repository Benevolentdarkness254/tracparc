// A conflicting row is an object of the fields the source supplied — the
// server sends the whole row, not a label. The reviewer wants the identifying
// fields (the name, the plate, the phone, the route endpoints), not the raw
// JSON and not "[object Object]".
//
// Both screens that show a conflict (the review queue and the dry-run result)
// use this, so a conflict reads the same wherever it is shown.
const ROW_FIELDS = ['name', 'plate', 'phone', 'origin', 'destination', 'external_id'];

export function describeRow(row: Record<string, string> | undefined): string {
  if (!row) return '—';
  const parts = ROW_FIELDS.map((f) => row[f]).filter((v): v is string => !!v);
  return parts.length > 0 ? parts.join(' · ') : JSON.stringify(row);
}

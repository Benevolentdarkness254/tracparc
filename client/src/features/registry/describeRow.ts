// Conflict rows arrive as raw field objects; show the identifying fields, not
// JSON. Shared so a conflict reads the same on the queue and the dry run.
const ROW_FIELDS = ['name', 'plate', 'phone', 'origin', 'destination', 'external_id'];

export function describeRow(row: Record<string, string> | undefined): string {
  if (!row) return '—';
  const parts = ROW_FIELDS.map((f) => row[f]).filter((v): v is string => !!v);
  return parts.length > 0 ? parts.join(' · ') : JSON.stringify(row);
}

// Human-readable dates without Intl: Hermes does not always ship locale data,
// and the same timestamp must read identically on device and web.
const MONTHS = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
];

function parse(value: string | number | Date): Date | null {
  const d = value instanceof Date ? value : new Date(value);
  return Number.isNaN(d.getTime()) ? null : d;
}

const pad = (n: number) => String(n).padStart(2, '0');

/** "8 Dec 2026" */
export function formatDate(value: string | number | Date): string {
  const d = parse(value);
  if (!d) return '';
  return `${d.getDate()} ${MONTHS[d.getMonth()]} ${d.getFullYear()}`;
}

/** "14:51" — 24-hour clock, no locale. */
export function formatTime(value: string | number | Date): string {
  const d = parse(value);
  if (!d) return '';
  return `${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

/** "8 Dec 2026, 14:51" */
export function formatDateTime(value: string | number | Date): string {
  const d = parse(value);
  if (!d) return '';
  return `${formatDate(d)}, ${formatTime(d)}`;
}

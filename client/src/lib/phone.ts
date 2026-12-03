// Kenyan numbers are stored in E.164 (+254 + 9 digits, starting 7 or 1). Normalise local input
// before the API; invalid input returns null so callers can show a validation error offline.

const KE_E164 = /^\+254[17][0-9]{8}$/;

/**
 * Normalise a Kenyan phone number to E.164 (+2547XXXXXXXX). Accepts +254…, 254…, 07…
 * and bare 9-digit input, stripping spaces/dashes; returns null when invalid.
 */
export function normalizeKePhone(raw: string): string | null {
  const cleaned = raw.trim().replace(/[\s-]/g, '');
  if (!cleaned) return null;

  let candidate: string;
  if (cleaned.startsWith('+')) {
    candidate = cleaned;
  } else if (cleaned.startsWith('254')) {
    candidate = `+${cleaned}`;
  } else if (cleaned.startsWith('0')) {
    candidate = `+254${cleaned.slice(1)}`;
  } else if (/^[0-9]{9}$/.test(cleaned)) {
    candidate = `+254${cleaned}`;
  } else {
    candidate = cleaned; // let the regex reject it
  }

  return KE_E164.test(candidate) ? candidate : null;
}

export function isValidKePhone(raw: string): boolean {
  return normalizeKePhone(raw) !== null;
}

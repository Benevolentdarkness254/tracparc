// Kenyan phone numbers are stored server-side in E.164 form (+254 + 9 digits,
// starting with 7 or 1). Users on a phone keypad naturally type the local
// 07... form (and the phone-pad makes the leading "+" awkward). Normalise the
// common input forms to E.164 BEFORE calling the API so a local number matches
// the provisioned user record. Invalid input returns null so callers can show
// a validation error without hitting the network.

const KE_E164 = /^\+254[17][0-9]{8}$/; // +254, then 7/1, then 8 digits = 9 digits

/**
 * Normalise a Kenyan phone number to E.164 (+2547XXXXXXXX).
 * Accepts: +254..., 254..., 07... (local) and bare 9-digit numbers.
 * Strips spaces and dashes. Returns null when the result is not a valid KE E.164.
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
    // Local form: 0 + 9 digits -> +254 + 9 digits.
    candidate = `+254${cleaned.slice(1)}`;
  } else if (/^[0-9]{9}$/.test(cleaned)) {
    candidate = `+254${cleaned}`;
  } else {
    candidate = cleaned; // let the regex reject it
  }

  return KE_E164.test(candidate) ? candidate : null;
}

/** True when the input normalises to a valid Kenyan E.164 number. */
export function isValidKePhone(raw: string): boolean {
  return normalizeKePhone(raw) !== null;
}

// Pure-JS base64url decode for JWT claims. Hermes/JSC don't reliably expose
// atob, and we must not pull a dependency for ~10 lines. Payload claims
// (sub/sacco/role/scope) are ASCII, so a byte-oriented decode is sufficient.
export interface AccessClaims {
  sub: string; // user id
  sacco: string; // sacco id (0 for a customer: their records span SACCOs)
  role: string;
  // scope says which world the session acts in (D17): a SACCO staff role is
  // locked to one tenant, a customer's records span every SACCO they belong
  // to, and TracPrac's tech admin serves the whole platform. Older tokens
  // carry no claim, so scopeForRole fills the default.
  scope: string;
  exp?: number;
  typ?: string;
}

// Scope defaults. The server signs `scope` explicitly; this mirror keeps the
// client usable against a token minted before the claim existed.
export function scopeForRole(role: string): string {
  if (role === 'customer') return 'network';
  if (role === 'tech_admin') return 'platform';
  return 'tenant';
}

const B64 =
  'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';

function base64UrlDecode(input: string): string {
  const normalized = input.replace(/-/g, '+').replace(/_/g, '/');
  const padded = normalized + '='.repeat((4 - (normalized.length % 4)) % 4);
  let out = '';
  for (let i = 0; i < padded.length; i += 4) {
    const n0 = B64.indexOf(padded[i] ?? '');
    const n1 = B64.indexOf(padded[i + 1] ?? '');
    const n2 = B64.indexOf(padded[i + 2] ?? '');
    const n3 = B64.indexOf(padded[i + 3] ?? '');
    // A padding '=' (or a missing slot) maps to -1. Using -1 directly in the
    // bit math sets every high bit (e.g. -1 << 6 fills bits 6+), corrupting
    // the FIRST decoded byte too and leaving a trailing 0xFF. Normalize to 0
    // for the arithmetic, but remember the originals to know how many bytes
    // this group actually carries.
    const c0 = n0 < 0 ? 0 : n0;
    const c1 = n1 < 0 ? 0 : n1;
    const c2 = n2 < 0 ? 0 : n2;
    const c3 = n3 < 0 ? 0 : n3;
    const n = ((c0 << 18) | (c1 << 12) | (c2 << 6) | c3) >>> 0;
    out += String.fromCharCode((n >> 16) & 0xff);
    if (n2 >= 0) out += String.fromCharCode((n >> 8) & 0xff);
    if (n3 >= 0) out += String.fromCharCode(n & 0xff);
  }
  return out;
}

export function decodeAccessClaims(token: string): AccessClaims | null {
  try {
    const parts = token.split('.');
    if (parts.length < 2) return null;
    const payload = parts[1];
    if (!payload) return null;
    const json = base64UrlDecode(payload);
    const obj = JSON.parse(json) as Record<string, unknown>;
    if (
      typeof obj.sub !== 'string' ||
      typeof obj.sacco !== 'string' ||
      typeof obj.role !== 'string'
    ) {
      return null;
    }
    return {
      sub: obj.sub,
      sacco: obj.sacco,
      role: obj.role,
      scope: typeof obj.scope === 'string' ? obj.scope : scopeForRole(obj.role),
      exp: typeof obj.exp === 'number' ? obj.exp : undefined,
      typ: typeof obj.typ === 'string' ? obj.typ : undefined,
    };
  } catch {
    return null;
  }
}

// True when the token is expired (or expires within `skewSeconds`).
export function isExpired(claims: AccessClaims, skewSeconds = 30): boolean {
  if (claims.exp === undefined) return false;
  return Date.now() / 1000 + skewSeconds >= claims.exp;
}

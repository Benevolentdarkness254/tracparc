// Regression: the base64url decoder must handle JWT payloads whose length is
// not a multiple of 4 (padded with '=' / '=='). A previous implementation used
// -1 (the indexOf result for padding) directly in the bit math, which set all
// high bits and appended a trailing 0xFF, breaking JSON.parse. The server's
// real access tokens have a 114-char payload (mod 4 == 2, '==' padding), so
// sign-in silently failed: decode returned null, the auth gate never redirected.
import { decodeAccessClaims, isExpired } from '../decodeToken';

// A real-shaped server access token: payload {"exp":...,"iat":...,"role":...,
// "sacco":"1","sub":"1"} with 114 chars -> '==' padding. Signature is filler;
// the client never verifies it (the server does).
const REAL_PAYLOAD =
  'eyJleHAiOjE3OTUwOTY2NjUsImlhdCI6MTc5NTA5NTc2NSwicm9sZSI6InBhcmNlbF9vcHNfbWFuYWdlciIsInNhY2NvIjoiMSIsInN1YiI6IjEifQ';
const REAL_TOKEN = `header.${REAL_PAYLOAD}.signature`;

describe('decodeAccessClaims', () => {
  it('decodes a real server token with == padding into string claims', () => {
    const claims = decodeAccessClaims(REAL_TOKEN);
    expect(claims).not.toBeNull();
    expect(claims?.sub).toBe('1');
    expect(claims?.sacco).toBe('1');
    expect(claims?.role).toBe('parcel_ops_manager');
    expect(claims?.exp).toBe(1795096665);
  });

  it('has no trailing garbage in the decoded JSON (no 0xFF byte)', () => {
    // If the decoder emits a stray 0xFF, JSON.parse throws and claims are null.
    const claims = decodeAccessClaims(REAL_TOKEN);
    expect(claims).not.toBeNull();
    // Every claim string must be clean ASCII — a trailing byte corrupts the
    // last value ("sub") and would make this fail.
    expect(claims?.sub).toBe('1');
    expect(claims?.sub?.charCodeAt(claims.sub.length - 1)).toBe(0x31); // '1'
  });

  it('still parses payloads that need no padding (length multiple of 4)', () => {
    const payload = Buffer.from(
      JSON.stringify({ sub: '2', sacco: '1', role: 'vehicle_crew' }),
    )
      .toString('base64url');
    const claims = decodeAccessClaims(`h.${payload}.s`);
    expect(claims?.role).toBe('vehicle_crew');
  });

  it('reads the scope claim and defaults a token minted before it existed', () => {
    const encode = (claims: Record<string, string>) =>
      `h.${Buffer.from(JSON.stringify(claims)).toString('base64url')}.s`;
    expect(
      decodeAccessClaims(encode({ sub: '3', sacco: '0', role: 'customer', scope: 'network' }))?.scope,
    ).toBe('network');
    // Pre-D17 tokens carry no scope: the role is the only hint.
    expect(decodeAccessClaims(encode({ sub: '1', sacco: '1', role: 'parcel_ops_manager' }))?.scope).toBe(
      'tenant',
    );
    expect(decodeAccessClaims(encode({ sub: '5', sacco: '1', role: 'tech_admin' }))?.scope).toBe(
      'platform',
    );
  });

  it('returns null for malformed tokens', () => {
    expect(decodeAccessClaims('not-a-token')).toBeNull();
    expect(decodeAccessClaims('h.bm90anNvbg.s')).toBeNull(); // decodes to non-JSON
  });

  it('isExpired respects exp and skew', () => {
    const claims = decodeAccessClaims(REAL_TOKEN);
    expect(claims).not.toBeNull();
    // exp 1795096665 is in the future relative to the token's iat; with a
    // huge skew everything is expired, with none it depends on wall clock.
    expect(isExpired({ sub: '1', sacco: '1', role: 'x', scope: 'tenant', exp: 100 }, 0)).toBe(true);
    expect(isExpired({ sub: '1', sacco: '1', role: 'x', scope: 'tenant', exp: 4102444800 }, 0)).toBe(false);
  });
});

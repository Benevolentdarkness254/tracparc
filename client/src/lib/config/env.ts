// Runtime configuration for the API base URL.
//
// The value comes from the Expo public env (EXPO_PUBLIC_API_BASE_URL) so a
// device build can be pointed at a LAN address without a code change. The
// fallbacks keep a fresh checkout runnable: the laptop API listens on :8080,
// and the Android emulator reaches the host loopback on 10.0.2.2.
//
// Kept in its own module (not inline in client.ts) so the axios instance and
// the refresh call read the SAME value — a mismatch there would send the
// refresh to a different host than the request that triggered it.
const DEFAULT_API_BASE_URL = 'http://localhost:8080';

export const API_BASE_URL = (
  process.env.EXPO_PUBLIC_API_BASE_URL ?? DEFAULT_API_BASE_URL
).replace(/\/+$/, '');
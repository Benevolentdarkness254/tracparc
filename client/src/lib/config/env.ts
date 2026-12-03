// API base URL from EXPO_PUBLIC_API_BASE_URL (fallback localhost:8080; the Android emulator
// reaches the host on 10.0.2.2), so a device build can point at a LAN address. Its own module
// so the axios instance and the refresh call read the SAME value.
const DEFAULT_API_BASE_URL = 'http://localhost:8080';

export const API_BASE_URL = (
  process.env.EXPO_PUBLIC_API_BASE_URL ?? DEFAULT_API_BASE_URL
).replace(/\/+$/, '');
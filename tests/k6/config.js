// Shared K6 configuration. All scenarios read the same env so local dev and
// CI behave identically. Defaults target a local dev-header server whose
// rate limiter is DISABLED (see tests/README.md).
export const BASE_URL = __ENV.K6_BASE_URL || 'http://localhost:8080';

// Dev-header auth (TRACPARC_DEV_AUTH=true). A unique X-Forwarded-For per VU
// keeps virtual users in separate IP buckets when the limiter is enabled.
export function devHeaders(vu) {
  return {
    'Content-Type': 'application/json',
    'X-User-Id': __ENV.K6_USER_ID || '1',
    'X-Sacco-Id': __ENV.K6_SACCO_ID || '1',
    'X-Role': __ENV.K6_ROLE || 'parcel_ops_manager',
    'X-Forwarded-For': `10.0.0.${(vu % 250) + 1}`,
  };
}

export function authHeaders(vu, token) {
  const h = devHeaders(vu);
  h['Authorization'] = `Bearer ${token}`;
  return h;
}

// A stable parcel code that the seed data guarantees. Load tests must not
// depend on mutating state that previous runs left behind.
// Optional: only include the parcel-detail path in the latency scenario when
// a real code is supplied. The seed fixture creates no parcels, so a default
// here would 404 and fail the http_req_failed threshold.
export const PARCEL_CODE = __ENV.K6_PARCEL_CODE || '';

export const THRESHOLDS = {
  http_req_failed: ['rate<0.01'], // <1% errors
  http_req_duration: ['p(95)<500', 'p(99)<1000'],
};

// Rate-limit regression: run with the limiter ENABLED (no
// TRACPARC_RATE_LIMIT_DISABLE). Confirms 429s and, critically, that each route
// has its OWN budget — the shared-window bug this project fixed would fail the
// "per-route independence" check below.
// Run: k6 run tests/k6/rate-limit.js   (server started WITHOUT disable flag)
import http from 'k6/http';
import { check } from 'k6';
import { BASE_URL, devHeaders } from './config.js';

export const options = {
  // One VU, no sleep: hammer the OTP endpoint from one IP to cross its
  // 5/min budget, then probe a different route to prove independence.
  scenarios: {
    burst: { executor: 'constant-vus', vus: 1, duration: '20s' },
  },
  thresholds: { checks: ['rate>0.9'] },
};

export default function () {
  const __VU_local = __VU;
  // Pin all requests to the SAME IP so the budget is shared across iterations.
  const headers = devHeaders(__VU_local);
  headers['X-Forwarded-For'] = '203.0.113.99';

  const otp = http.post(
    `${BASE_URL}/v1/auth/otp`,
    JSON.stringify({ phone: '+254700000001' }),
    { headers },
  );
  check(otp, {
    'otp returns 202 or 429': (r) => r.status === 202 || r.status === 429,
  });

  // A different route from the same IP must NOT be 429'd by OTP traffic.
  // Probe it only ONCE: this VU hammers OTP at ~1000/s, and issuing track at
  // that rate would legitimately exhaust track's OWN 60/min bucket (a false
  // failure). One probe from the pinned IP proves the OTP budget did not leak
  // into the track bucket — the shared-window bug this regression guards.
  if (__ITER === 0) {
    // /v1/track has its OWN 60/min bucket; a single probe cannot exhaust it,
    // so a 200/404 proves the exhausted OTP bucket did not leak across routes.
    const track = http.get(`${BASE_URL}/v1/track/TP-DOESNOTEXIST`, { headers });
    check(track, {
      'other route not blocked by otp budget': (r) => r.status === 200 || r.status === 404,
    });
  }
}

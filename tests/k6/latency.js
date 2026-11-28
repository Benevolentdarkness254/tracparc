// Latency test: ramping VUs against read endpoints, asserting p95/p99.
// Run: k6 run tests/k6/latency.js
import http from 'k6/http';
import { check, sleep } from 'k6';
import { BASE_URL, devHeaders, PARCEL_CODE, THRESHOLDS } from './config.js';

export const options = {
  scenarios: {
    ramp_reads: {
      executor: 'ramping-vus',
      startVUs: 0,
      stages: [
        { duration: '30s', target: 20 },
        { duration: '1m', target: 50 },
        { duration: '30s', target: 0 },
      ],
      gracefulRampDown: '10s',
    },
  },
  thresholds: THRESHOLDS,
};

export default function () {
  const __VU_local = __VU;
  // Endpoints guaranteed to answer 200 on a freshly seeded DB. The parcel
  // detail path is included only when the caller supplies a real code via
  // K6_PARCEL_CODE — the seed fixture has no parcels, so a hardcoded code
  // would 404 and trip the http_req_failed threshold.
  const paths = [
    `${BASE_URL}/healthz`,
    `${BASE_URL}/v1/rates`,
    `${BASE_URL}/v1/my/parcels`,
    `${BASE_URL}/v1/routes`,
  ];
  if (PARCEL_CODE) paths.push(`${BASE_URL}/v1/parcels/${PARCEL_CODE}`);
  for (const url of paths) {
    const res = http.get(url, { headers: devHeaders(__VU_local) });
    check(res, { [`${url} 200`]: (r) => r.status === 200 });
  }
  sleep(1);
}

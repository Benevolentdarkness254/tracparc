// User simulation: arrival-rate flow mimicking a realistic session —
// health check → register a parcel → public track → append a custody event
// with a UNIQUE event_uuid per VU/iteration (idempotency-safe) → complaint.
// Registers its own parcel so it never depends on leftover state from other
// runs; the fixture seed has no parcels.
// Run: k6 run tests/k6/user-simulation.js
import http from 'k6/http';
import { check, sleep } from 'k6';
import { randomSeed } from 'k6';
import { BASE_URL, devHeaders } from './config.js';

randomSeed(Math.floor(Math.random() * 1e9));

export const options = {
  scenarios: {
    arrivals: {
      executor: 'constant-arrival-rate',
      rate: 10,
      timeUnit: '1s',
      duration: '1m',
      preAllocatedVUs: 20,
      maxVUs: 50,
    },
  },
  thresholds: { http_req_failed: ['rate<0.05'] },
};

// UUID-shaped string unique to this VU + iteration (idempotency-safe).
function uuidFor(vu, iter) {
  const base = `${vu}${Date.now()}${iter}`.padEnd(32, '0').slice(0, 32);
  return `${base.slice(0, 8)}-${base.slice(8, 12)}-4${base.slice(13, 16)}-8${base.slice(17, 20)}-${base.slice(20, 32)}`;
}

export default function () {
  const vu = __VU;
  const iter = __ITER;
  const h = devHeaders(vu);

  let r = http.get(`${BASE_URL}/healthz`);
  check(r, { 'health 200': (x) => x.status === 200 });

  // Register a fresh parcel (ops role). The seed guarantees route 1 and an ops user.
  const phone = `+2547${String(vu).padStart(2, '0')}000${String(iter % 100).padStart(2, '0')}`;
  const reg = {
    route_id: 1,
    sender_name: `Load Sender ${vu}`,
    sender_phone: phone,
    recipient_name: `Load Recipient ${vu}`,
    recipient_phone: `+2547900${String(vu).padStart(4, '0')}`,
  };
  r = http.post(`${BASE_URL}/v1/parcels`, JSON.stringify(reg), { headers: h });
  check(r, { 'register 201': (x) => x.status === 201 });

  if (r.status === 201) {
    const body = JSON.parse(r.body);
    const code = body.code;
    const id = body.id;

    r = http.get(`${BASE_URL}/v1/track/${code}`);
    check(r, { 'public track 200': (x) => x.status === 200 });

    // Append an in_transit event with a unique uuid (crew may record it).
    const ch = devHeaders(vu);
    ch['X-User-Id'] = __ENV.K6_CREW_ID || '2';
    ch['X-Role'] = 'vehicle_crew';
    const ev = {
      events: [{
        event_uuid: uuidFor(vu, iter),
        parcel_id: id,
        event_type: 'in_transit',
        captured_at: new Date().toISOString(),
        payload: JSON.stringify({ depot: 'Nakuru' }),
      }],
    };
    r = http.post(`${BASE_URL}/v1/events`, JSON.stringify(ev), { headers: ch });
    check(r, { 'events 200': (x) => x.status === 200 });
  }

  sleep(1);
}

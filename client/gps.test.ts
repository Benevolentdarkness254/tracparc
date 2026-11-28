// gps.test.ts — exercises the GPS outbox exactly like sync.test.ts does
// for custody: offline capture, dedup, flaky network, replay, rejection.
import assert from "node:assert/strict";
import {
    captureGps, drainGps, GpsHttpError,
} from "./gps_outbox.ts";
import {openGpsDatabase} from "./testdb.ts";

const db = openGpsDatabase();

// --- capture three fixes while the device is OFFLINE ---
const id1 = captureGps(db, {vehicleId: 1, lat: -1.28, lon: 36.82, recordedAt: "2026-11-16T08:00:00Z"});
const id2 = captureGps(db, {vehicleId: 1, lat: -0.28, lon: 35.29, recordedAt: "2026-11-16T09:00:00Z"});
captureGps(db, {vehicleId: 2, lat: -0.09, lon: 34.76, recordedAt: "2026-11-16T09:05:00Z"});
assert.ok(id1 !== null && id2 !== null, "fixes queued");

// the same (vehicle, device-time) fix is never queued twice
const dup = captureGps(db, {vehicleId: 1, lat: -1.28, lon: 36.82, recordedAt: "2026-11-16T08:00:00Z"});
assert.equal(dup, null, "duplicate fix deduped at capture");
console.log("capture: 3 fixes queued offline, duplicate ignored");

// --- a stub server that behaves like ON CONFLICT (vehicle_id, recorded_at) ---
const seen = new Set<string>();
let failuresLeft = 2; // the network is down twice

async function flakyServer(batch: {vehicle_id: number; recorded_at: string}[]) {
    if (failuresLeft > 0) {
        failuresLeft--;
        throw new Error("network unreachable");
    }
    let accepted = 0;
    for (const p of batch) {
        const key = `${p.vehicle_id}@${p.recorded_at}`;
        if (!seen.has(key)) {
            seen.add(key);
            accepted++;
        }
    }
    return {accepted};
}

let r = await drainGps(db, flakyServer);
assert.equal(r.sent, 0, "nothing sent while offline");
const pending = db.prepare("SELECT COUNT(*) n FROM gps_outbox WHERE status='pending'").get() as {n: number};
assert.equal(pending.n, 3, "network failure leaves rows pending");
console.log("drain #1: network down -> attempts=1, status=pending");

await drainGps(db, flakyServer);
r = await drainGps(db, flakyServer);
assert.equal(r.sent, 3, "all three fixes sent once the network returns");
assert.equal(seen.size, 3, "server saw each fix exactly once");
console.log("drain #3: online -> 3 sent");

// --- lost response: the server recorded the fix but the answer never
// arrived. The row stays pending; the retry is safe because the server's
// ON CONFLICT turns the repeat into a duplicate (accepted=0). ---
captureGps(db, {vehicleId: 1, lat: -1.4, lon: 36.7, recordedAt: "2026-11-16T09:30:00Z"});
r = await drainGps(db, async (batch) => {
    for (const p of batch) seen.add(`${p.vehicle_id}@${p.recorded_at}`);
    throw new Error("connection reset after commit");
});
assert.equal(r.sent, 0, "lost response leaves the fix pending");
r = await drainGps(db, async () => ({accepted: 0})); // server already has it
assert.equal(r.sent, 1, "replay with accepted=0 still marks the row sent");
console.log("replay: lost response retried; accepted=0 counts as success");

// --- domain rejection parks with the reason; 429 stays retryable ---
captureGps(db, {vehicleId: 99, lat: 0, lon: 0, recordedAt: "2026-11-16T10:00:00Z"});
r = await drainGps(db, async () => {
    throw new GpsHttpError(400, "unknown vehicle");
});
assert.equal(r.parked, 1, "4xx rejection parks immediately");
const parkedRow = db.prepare("SELECT last_error FROM gps_outbox WHERE vehicle_id=99").get() as {last_error: string};
assert.match(parkedRow.last_error, /unknown vehicle/, "park reason kept for a human");

captureGps(db, {vehicleId: 1, lat: -1.3, lon: 36.9, recordedAt: "2026-11-16T11:00:00Z"});
r = await drainGps(db, async () => {
    throw new GpsHttpError(429, "rate limit exceeded");
});
assert.equal(r.parked, 0, "429 is transient, not a rejection");
const stillPending = db.prepare("SELECT status FROM gps_outbox WHERE recorded_at='2026-11-16T11:00:00Z'").get() as {status: string};
assert.equal(stillPending.status, "pending", "rate-limited fix stays pending");
console.log("rejection: 400 parked with reason; 429 left pending");

console.log("gps.test.ts: all assertions passed");
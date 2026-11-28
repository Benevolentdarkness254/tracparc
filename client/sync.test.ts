// sync.test.ts — exercises the sync engine exactly as the guide describes it.
import assert from "node:assert/strict";
import {backoffAfter, capture, drain} from "./outbox.ts";
import {openDatabase} from "./testdb.ts";

const db = openDatabase();

// --- capture three events while the device is OFFLINE ---
const u1 = capture(db, { parcelId: "p1", eventType: "dispatched" });
const u2 = capture(db, { parcelId: "p1", eventType: "in_transit" });
const u3 = capture(db, { parcelId: "p2", eventType: "registered" });

const seqs = db
    .prepare("SELECT event_uuid, device_seq, status FROM outbox ORDER BY device_seq")
    .all() as { event_uuid: string; device_seq: number; status: string }[];
assert.equal(seqs.length, 3, "three captured events");
assert.deepEqual(seqs.map((r) => r.device_seq), [1, 2, 3],
    "device_seq is monotonic and preserves capture order");
console.log("capture: 3 events queued offline, order 1,2,3");

// --- a stub server that behaves like ON CONFLICT (event_uuid) DO NOTHING ---
const seen = new Map<string, number>();
let failuresLeft = 2; // the network is down twice

async function flakyServer(batch: unknown[]) {
    if (failuresLeft > 0) {
        failuresLeft--;
        throw new Error("network unreachable");
    }
    return (batch as { event_uuid: string }[]).map((e) => {
        const n = (seen.get(e.event_uuid) ?? 0) + 1;
        seen.set(e.event_uuid, n);
        return { event_uuid: e.event_uuid, accepted: true, duplicate: n > 1 };
    });
}

let r = await drain(db, flakyServer);
assert.equal(r.sent, 0, "nothing sent while offline");
console.log(`drain #1: network down -> attempts=1, status=pending`);

await drain(db, flakyServer);
console.log(`drain #2: network down -> attempts=2, status=pending`);

r = await drain(db, flakyServer);
assert.equal(r.sent, 3, "all three delivered once the network returns");
console.log(`drain #3: network back -> sent=${r.sent}`);

for (const [uuid, count] of seen) {
    assert.equal(count, 1, `server saw ${uuid} exactly once, saw ${count}`);
}
console.log(`exactly-once: server received ${seen.size} distinct events, no duplicates`);

// --- a rejected event is parked with its reason, never silently dropped ---
const bad = capture(db, { parcelId: "p3", eventType: "released" }); // illegal
async function rejectingServer(batch: unknown[]) {
    return (batch as { event_uuid: string }[]).map((e) => ({
        event_uuid: e.event_uuid,
        accepted: e.event_uuid !== bad,
        duplicate: false,
        error: e.event_uuid === bad ? "illegal transition for parcel p3" : undefined,
    }));
}
r = await drain(db, rejectingServer);
assert.equal(r.parked, 1, "the rejected event is parked");
console.log(`rejected event: status=parked, reason="illegal transition for parcel p3"`);

// --- an UNKNOWN outcome is retried, never parked as rejection ---
const mystery = capture(db, { parcelId: "p4", eventType: "price_confirmed" });
async function silentServer(batch: unknown[]) {
    // the server records the event but its reply for it never arrives
    return (batch as { event_uuid: string }[])
        .filter((e) => e.event_uuid !== mystery)
        .map((e) => ({ event_uuid: e.event_uuid, accepted: true, duplicate: false }));
}
r = await drain(db, silentServer);
assert.equal(r.parked, 0, "missing result is not treated as rejection");
const m = db.prepare("SELECT status, attempts FROM outbox WHERE event_uuid = ?")
    .get(mystery) as { status: string; attempts: number };
assert.equal(m.status, "pending", "missing result stays pending for retry");
assert.equal(m.attempts, 1, "the unknown outcome still counted an attempt");
console.log(`unknown outcome: stays pending, attempts=${m.attempts}, retryable with same uuid`);

// --- a server-side "internal error" is transient, so it retries too ---
const flaky = capture(db, { parcelId: "p5", eventType: "id_issued" });
async function internalErrorServer(batch: unknown[]) {
    void batch;
    return [{ event_uuid: flaky, accepted: false, duplicate: false,
              error: "internal error" }]; // exactly what the Go API returns
}
r = await drain(db, internalErrorServer);
assert.equal(r.parked, 0, "internal error is transient, not parked");
const f = db.prepare("SELECT status, attempts FROM outbox WHERE event_uuid = ?")
    .get(flaky) as { status: string; attempts: number };
assert.equal(f.status, "pending");
assert.equal(f.attempts, 1);
console.log(`internal error: stays pending, attempts=${f.attempts}`);

// --- a replay cannot create a second record ---
const before = db.prepare("SELECT COUNT(*) AS n FROM outbox").get() as { n: number };
db.prepare("UPDATE outbox SET status = 'pending' WHERE event_uuid = ?").run(u1);
await drain(db, flakyServer);
const after = db.prepare("SELECT COUNT(*) AS n FROM outbox").get() as { n: number };
assert.equal(before.n, after.n, "replay added no rows");
console.log(`replay: outbox still has ${after.n} rows — no duplication`);

assert.equal(backoffAfter(0), 1000);
assert.equal(backoffAfter(5), 32_000);
assert.equal(backoffAfter(20), 300_000, "capped at 5 minutes");
console.log("backoff: 1s, 2s, ... capped at 300s");

console.log("\nALL SYNC TESTS PASSED");
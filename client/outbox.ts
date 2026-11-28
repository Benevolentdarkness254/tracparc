// client/outbox.ts — the client-side database and sync engine.
// Platform-agnostic: every function takes the structural SqliteDatabase
// interface. Node tests use testdb.ts (node:sqlite); the app uses
// src/lib/db/adapter.ts (expo-sqlite). node:crypto is aliased to expo-crypto
// by metro.config.js when bundling for React Native.
import {randomUUID} from "node:crypto";
import type {SqliteDatabase} from "./src/lib/db/types";

export type OutboxStatus = "pending" | "sent" | "parked";

export interface CaptureInput {
    parcelId: string;
    eventType: string;
    payload?: unknown;
}

export interface OutboxRow {
    local_id: number;
    event_uuid: string;
    device_seq: number;
    parcel_id: string;
    event_type: string;
    payload: string;
    captured_at: string;
    status: OutboxStatus;
    attempts: number;
    last_error: string | null;
}

export interface SendResult {
    event_uuid: string;
    accepted: boolean;
    duplicate: boolean;
    error?: string;
}

export type Sender = (events: unknown[]) => Promise<SendResult[]>;

export const SCHEMA = `
CREATE TABLE IF NOT EXISTS outbox (
  local_id    INTEGER PRIMARY KEY AUTOINCREMENT,
  event_uuid  TEXT NOT NULL UNIQUE,
  device_seq  INTEGER NOT NULL,
  parcel_id   TEXT NOT NULL,
  event_type  TEXT NOT NULL,
  payload     TEXT NOT NULL DEFAULT '{}',
  captured_at TEXT NOT NULL,
  status      TEXT NOT NULL DEFAULT 'pending'
                CHECK (status IN ('pending','sent','parked')),
  attempts    INTEGER NOT NULL DEFAULT 0,
  last_error  TEXT,
  created_at  TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS outbox_drain_idx ON outbox (status, device_seq);

CREATE TABLE IF NOT EXISTS config_cache (
  key        TEXT PRIMARY KEY,
  json       TEXT NOT NULL,
  fetched_at TEXT NOT NULL
);`;

// capture() is the ONLY way a custody event is born on the device.
export function capture(db: SqliteDatabase, input: CaptureInput): string {
    const eventUuid = randomUUID(); // generated ONCE, at capture time
    const capturedAt = new Date().toISOString();

    db.exec("BEGIN IMMEDIATE"); // one local transaction: action + outbox row
    try {
        const row = db
            .prepare("SELECT COALESCE(MAX(device_seq), 0) + 1 AS next FROM outbox")
            .get() as { next: number };
        db.prepare(
            `INSERT INTO outbox
         (event_uuid, device_seq, parcel_id, event_type, payload, captured_at)
       VALUES (?, ?, ?, ?, ?, ?)`,
        ).run(
            eventUuid,
            row.next,
            input.parcelId,
            input.eventType,
            JSON.stringify(input.payload ?? {}),
            capturedAt,
        );
        db.exec("COMMIT");
        return eventUuid;
    } catch (err) {
        db.exec("ROLLBACK");
        throw err;
    }
}

// unknownOutcome reports whether a SendResult gives no trustworthy verdict
// on the event itself. Two shapes qualify: the result is MISSING entirely
// (partial response, the server skipped the row — treating that as rejection
// would park events that may already be in the custody log), or the server
// returned exactly "internal error", the string the Go API answers with when
// ingest failed server-side — a transient condition, not a domain verdict.
function unknownOutcome(res: SendResult | undefined): boolean {
    return !res || res.error === "internal error";
}

export interface DrainOptions {
    batchSize?: number;
    parkAfterAttempts?: number;
}

// drain() pushes the outbox to the server. Order is preserved, retries are
// idempotent by event_uuid, and nothing is ever deleted: a row is either
// 'sent' or 'parked' with the reason a human needs to see.
export async function drain(
    db: SqliteDatabase,
    send: Sender,
    opts: DrainOptions = {},
): Promise<{ sent: number; parked: number }> {
    const batchSize = opts.batchSize ?? 20;
    const parkAfter = opts.parkAfterAttempts ?? 10;

    let sent = 0;
    let parked = 0;

    for (;;) {
        const rows = db
            .prepare(
                `SELECT * FROM outbox WHERE status = 'pending'
         ORDER BY device_seq LIMIT ?`,
            )
            .all(batchSize) as unknown as OutboxRow[];
        if (rows.length === 0) break;

        let results: SendResult[];
        try {
            results = await send(
                rows.map((r) => ({
                    event_uuid: r.event_uuid,
                    parcel_id: r.parcel_id,
                    event_type: r.event_type,
                    payload: r.payload,
                    captured_at: r.captured_at,
                })),
            );
        } catch (err) {
            // Network failure: nothing is known about these events, so they stay
            // pending and are retried later with the SAME uuid.
            const message = String(err);
            db.exec("BEGIN IMMEDIATE");
            try {
                for (const r of rows) {
                    const nextAttempts = r.attempts + 1;
                    const status: OutboxStatus =
                        nextAttempts >= parkAfter ? "parked" : "pending";
                    if (status === "parked") parked++;
                    db.prepare(
                        `UPDATE outbox SET attempts = ?, status = ?, last_error = ?
             WHERE local_id = ?`,
                    ).run(nextAttempts, status, message, r.local_id);
                }
                db.exec("COMMIT");
            } catch (e) {
                db.exec("ROLLBACK");
                throw e;
            }
            return { sent, parked };
        }

        const byUuid = new Map(results.map((r) => [r.event_uuid, r]));
        // outcome classification: known-accepted → 'sent'; unknown or
        // transient → attempts+1 and park only after parkAfter; a real
        // domain rejection → park immediately with the server's reason.
        let progressed = 0;
        db.exec("BEGIN IMMEDIATE");
        try {
            for (const r of rows) {
                const res = byUuid.get(r.event_uuid);
                if (res && (res.accepted || res.duplicate)) {
                    // duplicate counts as success: the record is in the log
                    db.prepare(
                        `UPDATE outbox SET status = 'sent', last_error = NULL WHERE local_id = ?`,
                    ).run(r.local_id);
                    sent++;
                    progressed++;
                } else if (unknownOutcome(res)) {
                    // Not "the server refused it": the outcome is UNKNOWN, so
                    // the event may already be recorded. Retrying carries the
                    // same event_uuid, and ON CONFLICT DO NOTHING turns that
                    // into a duplicate — never a second custody record.
                    const nextAttempts = r.attempts + 1;
                    const status: OutboxStatus =
                        nextAttempts >= parkAfter ? "parked" : "pending";
                    if (status === "parked") {
                        parked++;
                        progressed++;
                    }
                    db.prepare(
                        `UPDATE outbox SET attempts = ?, status = ?, last_error = ? WHERE local_id = ?`,
                    ).run(
                        nextAttempts,
                        status,
                        res?.error ?? "no result from server",
                        r.local_id,
                    );
                } else {
                    // The server refused it (illegal transition, unknown parcel).
                    // Retrying cannot help, so park it for a human with the reason.
                    db.prepare(
                        `UPDATE outbox SET status = 'parked', attempts = attempts + 1,
             last_error = ? WHERE local_id = ?`,
                    ).run(res!.error, r.local_id);
                    parked++;
                    progressed++;
                }
            }
            db.exec("COMMIT");
        } catch (e) {
            db.exec("ROLLBACK");
            throw e;
        }
        // A batch that produced zero progress is re-selected unchanged on the
        // next loop iteration and re-sent forever inside this one drain()
        // call. Rows already grew but nothing moved off 'pending' — stop and
        // let the caller's backoff schedule the next attempt.
        if (progressed === 0) break;
    }

    return { sent, parked };
}

// backoffAfter returns the wait before the next attempt. Exponential,
// capped: 1s, 2s, 4s ... 5 minutes.
export function backoffAfter(attempts: number): number {
    return Math.min(1000 * 2 ** attempts, 300_000);
}
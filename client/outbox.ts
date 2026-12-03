// Offline-first outbox: each custody event is queued with a client-generated event_uuid, so retries never duplicate a custody record.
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

export function capture(db: SqliteDatabase, input: CaptureInput): string {
    const eventUuid = randomUUID();
    const capturedAt = new Date().toISOString();

    db.exec("BEGIN IMMEDIATE");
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

function unknownOutcome(res: SendResult | undefined): boolean {
    return !res || res.error === "internal error";
}

export interface DrainOptions {
    batchSize?: number;
    parkAfterAttempts?: number;
}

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
        let progressed = 0;
        db.exec("BEGIN IMMEDIATE");
        try {
            for (const r of rows) {
                const res = byUuid.get(r.event_uuid);
                if (res && (res.accepted || res.duplicate)) {
                    db.prepare(
                        `UPDATE outbox SET status = 'sent', last_error = NULL WHERE local_id = ?`,
                    ).run(r.local_id);
                    sent++;
                    progressed++;
                } else if (unknownOutcome(res)) {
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
        if (progressed === 0) break;
    }

    return { sent, parked };
}

export function backoffAfter(attempts: number): number {
    return Math.min(1000 * 2 ** attempts, 300_000);
}
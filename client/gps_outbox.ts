// client/gps_outbox.ts — the GPS twin of outbox.ts. Crew devices capture
// position fixes offline and flush them to POST /v1/positions on reconnect.
// The dedup key is (vehicle_id, recorded_at) — device time — on BOTH sides:
// the server's UNIQUE constraint + ON CONFLICT DO NOTHING makes every retry
// safe, exactly like event_uuid does for custody events (rule 3). Pings are
// telemetry, not the custody log: losing one delays the map, never evidence.
import type {SqliteDatabase} from "./src/lib/db/types";
import {backoffAfter} from "./outbox.ts";

export {backoffAfter};

export type GpsStatus = "pending" | "sent" | "parked";

export interface GpsCaptureInput {
    vehicleId: number;
    lat: number;
    lon: number;
    recordedAt?: string; // device time, ISO-8601; defaults to now
}

export interface GpsRow {
    local_id: number;
    vehicle_id: number;
    lat: number;
    lon: number;
    recorded_at: string;
    status: GpsStatus;
    attempts: number;
    last_error: string | null;
}

export interface GpsPing {
    vehicle_id: number;
    lat: number;
    lon: number;
    recorded_at: string;
}

// The server answers {"accepted": n} — n counts NEW rows; duplicates are
// silently ignored, which is success for the queue (the fix is recorded).
export type GpsSender = (positions: GpsPing[]) => Promise<{ accepted: number }>;

// GpsHttpError carries the HTTP status so drain() can tell a domain
// rejection (park — retrying cannot help) from a transient failure
// (stay pending — the fix may already be server-side).
export class GpsHttpError extends Error {
    readonly status: number;
    constructor(status: number, message: string) {
        super(message);
        this.status = status;
    }
}

export const GPS_SCHEMA = `
CREATE TABLE IF NOT EXISTS gps_outbox (
  local_id    INTEGER PRIMARY KEY AUTOINCREMENT,
  vehicle_id  INTEGER NOT NULL,
  lat         REAL NOT NULL,
  lon         REAL NOT NULL,
  recorded_at TEXT NOT NULL,
  status      TEXT NOT NULL DEFAULT 'pending'
                CHECK (status IN ('pending','sent','parked')),
  attempts    INTEGER NOT NULL DEFAULT 0,
  last_error  TEXT,
  created_at  TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE (vehicle_id, recorded_at)   -- the same dedup the server uses
);
CREATE INDEX IF NOT EXISTS gps_outbox_drain_idx ON gps_outbox (status, local_id);`;

// captureGps() queues one fix. The local UNIQUE constraint dedups at
// capture time too: the same (vehicle, device-time) fix is never queued
// twice, so a flaky GPS callback cannot bloat the queue. Returns the new
// row's local_id, or null when the fix was already queued.
export function captureGps(db: SqliteDatabase, input: GpsCaptureInput): number | null {
    const recordedAt = input.recordedAt ?? new Date().toISOString();
    db.exec("BEGIN IMMEDIATE"); // one local transaction, like custody capture
    try {
        const row = db.prepare(
            `INSERT INTO gps_outbox (vehicle_id, lat, lon, recorded_at)
       VALUES (?, ?, ?, ?)
       ON CONFLICT (vehicle_id, recorded_at) DO NOTHING
       RETURNING local_id`,
        ).get(input.vehicleId, input.lat, input.lon, recordedAt) as
            { local_id: number } | undefined;
        db.exec("COMMIT");
        return row?.local_id ?? null;
    } catch (err) {
        db.exec("ROLLBACK");
        throw err;
    }
}

export interface GpsDrainOptions {
    batchSize?: number;
    parkAfterAttempts?: number;
}

// isRejection: a 4xx verdict on the DATA (bad coordinates, unknown vehicle,
// role forbidden) — retrying the same payload cannot help. 401 (re-auth)
// and 429 (rate limit) are transient, not rejections.
function isRejection(err: unknown): err is GpsHttpError {
    return err instanceof GpsHttpError &&
        err.status >= 400 && err.status < 500 &&
        err.status !== 401 && err.status !== 429;
}

// drainGps() pushes pending fixes in capture order. Success marks the whole
// batch 'sent' — even fixes the server counted as duplicates, because a
// duplicate means the fix IS recorded. Network/5xx failures leave rows
// pending with attempts+1 (park only after the cap); a domain rejection
// parks immediately with the server's reason. Nothing is ever deleted.
export async function drainGps(
    db: SqliteDatabase,
    send: GpsSender,
    opts: GpsDrainOptions = {},
): Promise<{ sent: number; parked: number }> {
    // The server accepts at most 500 pings per request.
    const batchSize = Math.min(opts.batchSize ?? 100, 500);
    const parkAfter = opts.parkAfterAttempts ?? 10;

    let sent = 0;
    let parked = 0;

    for (;;) {
        const rows = db
            .prepare(
                `SELECT * FROM gps_outbox WHERE status = 'pending'
         ORDER BY local_id LIMIT ?`,
            )
            .all(batchSize) as unknown as GpsRow[];
        if (rows.length === 0) break;

        try {
            await send(rows.map((r) => ({
                vehicle_id: r.vehicle_id,
                lat: r.lat,
                lon: r.lon,
                recorded_at: r.recorded_at,
            })));
        } catch (err) {
            const message = String(err);
            const rejected = isRejection(err);
            let progressed = 0;
            db.exec("BEGIN IMMEDIATE");
            try {
                for (const r of rows) {
                    if (rejected) {
                        db.prepare(
                            `UPDATE gps_outbox SET status = 'parked', attempts = attempts + 1,
               last_error = ? WHERE local_id = ?`,
                        ).run(message, r.local_id);
                        parked++;
                        progressed++;
                    } else {
                        // Outcome UNKNOWN: the batch may already be recorded
                        // server-side. Retrying is safe — the server's
                        // ON CONFLICT turns repeats into duplicates.
                        const nextAttempts = r.attempts + 1;
                        const status: GpsStatus =
                            nextAttempts >= parkAfter ? "parked" : "pending";
                        if (status === "parked") {
                            parked++;
                            progressed++;
                        }
                        db.prepare(
                            `UPDATE gps_outbox SET attempts = ?, status = ?, last_error = ?
               WHERE local_id = ?`,
                        ).run(nextAttempts, status, message, r.local_id);
                    }
                }
                db.exec("COMMIT");
            } catch (e) {
                db.exec("ROLLBACK");
                throw e;
            }
            if (rejected) continue; // next batch may still go through
            return { sent, parked }; // transient: let backoff schedule the retry
        }

        db.exec("BEGIN IMMEDIATE");
        try {
            for (const r of rows) {
                db.prepare(
                    `UPDATE gps_outbox SET status = 'sent', last_error = NULL WHERE local_id = ?`,
                ).run(r.local_id);
                sent++;
            }
            db.exec("COMMIT");
        } catch (e) {
            db.exec("ROLLBACK");
            throw e;
        }
    }

    return { sent, parked };
}
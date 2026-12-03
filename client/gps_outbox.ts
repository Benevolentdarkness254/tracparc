// Offline-first GPS outbox: fixes are queued and flushed on reconnect; the (vehicle_id, recorded_at) dedup key makes every retry safe.
import type {SqliteDatabase} from "./src/lib/db/types";
import {backoffAfter} from "./outbox.ts";

export {backoffAfter};

export type GpsStatus = "pending" | "sent" | "parked";

export interface GpsCaptureInput {
    vehicleId: number;
    lat: number;
    lon: number;
    recordedAt?: string;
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

export type GpsSender = (positions: GpsPing[]) => Promise<{ accepted: number }>;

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

export function captureGps(db: SqliteDatabase, input: GpsCaptureInput): number | null {
    const recordedAt = input.recordedAt ?? new Date().toISOString();
    db.exec("BEGIN IMMEDIATE");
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

function isRejection(err: unknown): err is GpsHttpError {
    return err instanceof GpsHttpError &&
        err.status >= 400 && err.status < 500 &&
        err.status !== 401 && err.status !== 429;
}

export async function drainGps(
    db: SqliteDatabase,
    send: GpsSender,
    opts: GpsDrainOptions = {},
): Promise<{ sent: number; parked: number }> {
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
            if (rejected) continue;
            return { sent, parked };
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
// Custody capture — the bridge between a screen and the offline outbox.
//
// This is the ONLY way a custody event is born on the device (outbox.ts makes
// the same guarantee for the engine itself). Screens never call the API
// directly: captureCustody() writes the event to SQLite inside one local
// transaction and returns its client-generated uuid, so the event survives a
// restart, a crash or a week offline and can never be duplicated on retry
// (ANCHOR: append-only log, unique client event ids, offline-tolerant).
//
// rememberParcel() caches the numeric parcel id behind a scan code. Custody
// capture needs the id, but a depot handler usually only has the code from a
// QR label, so the mapping is learned from the lists the user can see and
// reused when they later record an event against that parcel.
import { capture } from '../../../outbox';
import { openAppDatabase } from '../db/adapter';
import type { SqliteDatabase } from '../db/types';

export interface CaptureRequest {
  parcelCode: string;
  eventType: string;
  payload?: unknown;
}

let db: SqliteDatabase | null = null;
function getDb(): SqliteDatabase {
  if (!db) db = openAppDatabase();
  return db;
}

// code → numeric id. Kept in memory for the session; the durable record is the
// outbox row itself, so losing this cache costs a lookup, never an event.
const parcelIds = new Map<string, number>();

export function rememberParcel(id: number, code: string): void {
  if (Number.isFinite(id) && code) parcelIds.set(code, id);
}

export function forgetParcels(): void {
  parcelIds.clear();
}

// captureCustody queues one event and resolves with its uuid. It throws when
// the parcel code is unknown, because an event without a parcel_id cannot be
// ingested and must not be silently dropped into the queue.
export async function captureCustody(req: CaptureRequest): Promise<string> {
  const parcelId = parcelIds.get(req.parcelCode);
  if (parcelId === undefined) {
    throw new Error(`Unknown parcel ${req.parcelCode} — open its list or detail screen first`);
  }
  return capture(getDb(), {
    parcelId: String(parcelId),
    eventType: req.eventType,
    payload: req.payload ?? {},
  });
}
// The ONLY way a custody event is born on the device: captureCustody() writes it to SQLite in
// one local transaction and returns its client-generated uuid, so the event survives a crash or
// a week offline and a retry can never duplicate it (append-only log, unique event ids).
// rememberParcel() caches the numeric id behind a scan code, learned from visible lists.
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

// Session-only cache; the durable record is the outbox row, so losing it costs a lookup.
const parcelIds = new Map<string, number>();

export function rememberParcel(id: number, code: string): void {
  if (Number.isFinite(id) && code) parcelIds.set(code, id);
}

export function forgetParcels(): void {
  parcelIds.clear();
}

// Queues one event and resolves with its uuid. Throws on an unknown code: an event without a
// parcel_id cannot be ingested, so it must not be silently dropped.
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
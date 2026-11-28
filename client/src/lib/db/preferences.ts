// Best-effort key/value persistence in the app SQLite config_cache (no extra
// dependency — reuses the outbox database). Used for lightweight UI preferences
// such as the theme mode. Every call is guarded: on web or in tests where native
// SQLite is unavailable we degrade silently instead of crashing the UI.
import { openAppDatabase } from './adapter';
import type { SqliteDatabase } from './types';

let cached: SqliteDatabase | null = null;

function getDb(): SqliteDatabase | null {
  if (cached) return cached;
  try {
    cached = openAppDatabase();
    return cached;
  } catch {
    return null;
  }
}

export function getPreference<T>(key: string): T | undefined {
  const db = getDb();
  if (!db) return undefined;
  try {
    const row = db.prepare('SELECT json FROM config_cache WHERE key = ?').get(key) as
      | { json: string }
      | undefined;
    return row ? (JSON.parse(row.json) as T) : undefined;
  } catch {
    return undefined;
  }
}

export function setPreference(key: string, value: unknown): void {
  const db = getDb();
  if (!db) return;
  try {
    db.prepare(
      `INSERT INTO config_cache (key, json, fetched_at) VALUES (?, ?, ?)
       ON CONFLICT(key) DO UPDATE SET json = excluded.json, fetched_at = excluded.fetched_at`,
    ).run(key, JSON.stringify(value), new Date().toISOString());
  } catch {
    // Persistence is best-effort; never block the UI on it.
  }
}

// The ONLY place in the app that touches expo-sqlite. Wraps its synchronous
// API in the structural SqliteDatabase interface the outbox engines consume.
//
// Prepare–execute–finalize per call: the engines never reuse a statement
// object across calls (they always inline db.prepare(sql).get/all/run), so
// per-call lifecycle is semantically identical to node:sqlite and avoids
// native statement-state bugs. Outbox volumes are small; the extra prepare
// cost is negligible.
import { openDatabaseSync, type SQLiteDatabase } from 'expo-sqlite';
import { SCHEMA } from '../../../outbox';
import { GPS_SCHEMA } from '../../../gps_outbox';
import type { SqliteDatabase, SqliteParam, SqliteStatement } from './types';

function wrapStatement(db: SQLiteDatabase, sql: string): SqliteStatement {
  // node:sqlite binds undefined as NULL; expo-sqlite rejects it. Normalize.
  const bind = (params: SqliteParam[]) => params.map((p) => (p === undefined ? null : p));
  return {
    get(...params: SqliteParam[]): unknown {
      const stmt = db.prepareSync(sql);
      try {
        // node:sqlite returns undefined for "no row"; expo returns null.
        return stmt.executeSync(...bind(params)).getFirstSync() ?? undefined;
      } finally {
        stmt.finalizeSync();
      }
    },
    all(...params: SqliteParam[]): unknown[] {
      const stmt = db.prepareSync(sql);
      try {
        return stmt.executeSync(...bind(params)).getAllSync();
      } finally {
        stmt.finalizeSync();
      }
    },
    run(...params: SqliteParam[]): unknown {
      const stmt = db.prepareSync(sql);
      try {
        return stmt.executeSync(...bind(params));
      } finally {
        stmt.finalizeSync();
      }
    },
  };
}

export function wrapDatabase(db: SQLiteDatabase): SqliteDatabase {
  return {
    exec(sql: string): void {
      db.execSync(sql);
    },
    prepare(sql: string): SqliteStatement {
      return wrapStatement(db, sql);
    },
  };
}

// One app database holds both outboxes plus the config cache (part of SCHEMA).
// CREATE TABLE IF NOT EXISTS makes this idempotent across launches.
export function openAppDatabase(name = 'tracparc.db'): SqliteDatabase {
  const db = openDatabaseSync(name);
  db.execSync(SCHEMA);
  db.execSync(GPS_SCHEMA);
  return wrapDatabase(db);
}

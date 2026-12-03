// The ONLY place in the app that touches expo-sqlite: it wraps the sync API in the
// structural SqliteDatabase interface the outbox engines consume (prepare–execute–finalize per call).
import { Platform } from 'react-native';
import { openDatabaseSync, type SQLiteDatabase } from 'expo-sqlite';
import { SCHEMA } from '../../../outbox';
import { GPS_SCHEMA } from '../../../gps_outbox';
import type { SqliteDatabase, SqliteParam, SqliteStatement } from './types';

// expo-sqlite's sync web API needs SharedArrayBuffer, absent in non-isolated LAN http:// pages.
function assertWebStorageAvailable() {
  if (Platform.OS !== 'web') return;
  const insecure = typeof window !== 'undefined' && !window.isSecureContext;
  if (insecure || typeof SharedArrayBuffer === 'undefined') {
    throw new Error(
      'Offline saving needs a secure browser context. Open TracPrac at http://localhost:8082 or over HTTPS — a LAN http:// address cannot use the on-device database.',
    );
  }
}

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

// One DB holds both outboxes plus the config cache; CREATE TABLE IF NOT EXISTS is idempotent.
export function openAppDatabase(name = 'tracparc.db'): SqliteDatabase {
  assertWebStorageAvailable();
  const db = openDatabaseSync(name);
  db.execSync(SCHEMA);
  db.execSync(GPS_SCHEMA);
  return wrapDatabase(db);
}

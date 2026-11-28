// Adapter smoke test (framework §5: REQUIRED before any bulk screen work).
// The expo-sqlite module is mocked with a node:sqlite-backed fake so the REAL
// outbox engines run through the adapter wrapper. This verifies the wrapper's
// contract — schema creation, get/all/run, null/undefined normalization —
// against real SQL execution. The native expo-sqlite behavior itself is
// verified on-device in Phase 6 (kill-app/relaunch acceptance).
import { capture, drain, type OutboxRow } from '../../../../outbox';
import { captureGps } from '../../../../gps_outbox';
import { openAppDatabase } from '../adapter';

jest.mock('expo-sqlite', () => ({
  openDatabaseSync: (_name: string) => {
    // Lazy require: jest.mock factories cannot reference out-of-scope imports.
    const { DatabaseSync } = require('node:sqlite');
    const db = new DatabaseSync(':memory:');
    return {
      execSync: (sql: string) => db.exec(sql),
      prepareSync: (sql: string) => {
        const stmt = db.prepare(sql);
        return {
          // Execute once per call, exactly like expo's executeSync. stmt.all
          // works for SELECT, INSERT and INSERT…RETURNING alike; the engines
          // never read changes/lastInsertRowId, so those are inert.
          executeSync: (...params: unknown[]) => {
            const rows = stmt.all(...(params as []));
            return {
              changes: 0,
              lastInsertRowId: 0,
              getFirstSync: () => rows[0] ?? null,
              getAllSync: () => rows,
            };
          },
          finalizeSync: () => {},
        };
      },
    };
  },
}));

describe('expo-sqlite adapter', () => {
  it('creates both outbox schemas plus config cache', () => {
    const db = openAppDatabase();
    const tables = db
      .prepare("SELECT name FROM sqlite_master WHERE type='table' ORDER BY name")
      .all() as { name: string }[];
    const names = tables.map((t) => t.name);
    expect(names).toContain('outbox');
    expect(names).toContain('gps_outbox');
    expect(names).toContain('config_cache');
  });

  it('normalizes no-row to undefined like node:sqlite', () => {
    const db = openAppDatabase();
    expect(db.prepare('SELECT * FROM outbox WHERE local_id = ?').get(999)).toBeUndefined();
  });

  it('runs the real custody outbox through the wrapper', async () => {
    const db = openAppDatabase();
    const uuid = capture(db, { parcelId: 'TP-TEST0001', eventType: 'registered', payload: {} });
    expect(uuid).toMatch(/^[0-9a-f-]{36}$/);

    const row = db.prepare('SELECT status FROM outbox WHERE event_uuid = ?').get(uuid) as {
      status: string;
    };
    expect(row.status).toBe('pending');

    const seen: string[] = [];
    const result = await drain(db, async (events) => {
      const rows = events as OutboxRow[];
      seen.push(...rows.map((e) => e.event_uuid));
      return rows.map((e) => ({ event_uuid: e.event_uuid, accepted: true, duplicate: false }));
    });
    expect(result.sent).toBe(1);
    expect(seen).toEqual([uuid]);
    expect(
      (db.prepare('SELECT status FROM outbox WHERE event_uuid = ?').get(uuid) as { status: string })
        .status,
    ).toBe('sent');
  });

  it('parks a rejected event with the server reason (undefined-safe binding)', async () => {
    const db = openAppDatabase();
    const uuid = capture(db, { parcelId: 'TP-TEST0002', eventType: 'released', payload: {} });
    const result = await drain(db, async (events) => {
      const rows = events as OutboxRow[];
      return rows.map((e) => ({
        event_uuid: e.event_uuid,
        accepted: false,
        duplicate: false,
        error: 'release code required',
      }));
    });
    expect(result.parked).toBe(1);
    const row = db.prepare('SELECT status, last_error FROM outbox WHERE event_uuid = ?').get(uuid) as {
      status: string;
      last_error: string;
    };
    expect(row.status).toBe('parked');
    expect(row.last_error).toBe('release code required');
  });

  it('runs the real GPS outbox through the wrapper, dedup intact', () => {
    const db = openAppDatabase();
    const ping = { vehicleId: 1, lat: -1.29, lon: 36.82, recordedAt: '2026-11-17T08:00:00Z' };
    const first = captureGps(db, ping);
    expect(first).not.toBeNull();
    expect(captureGps(db, ping)).toBeNull(); // UNIQUE(vehicle_id, recorded_at)
  });
});

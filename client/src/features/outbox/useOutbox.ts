// Outbox screen data — reads the LOCAL SQLite queue directly (never via the
// API). This is the device's offline evidence ledger: pending = will sync,
// sent = acknowledged, parked = rejected by the server with a reason.
import { useCallback, useEffect, useState } from 'react';
import { openAppDatabase } from '../../lib/db/adapter';
import type { OutboxRow, OutboxStatus } from '../../../outbox';

export interface OutboxSummary {
  pending: number;
  sent: number;
  parked: number;
  rows: OutboxRow[];
}

export function useOutbox() {
  const [data, setData] = useState<OutboxSummary>({ pending: 0, sent: 0, parked: 0, rows: [] });

  const refresh = useCallback(() => {
    try {
      const db = openAppDatabase();
      const rows = db
        .prepare('SELECT local_id, event_uuid, device_seq, parcel_id, event_type, payload, captured_at, status, attempts, last_error FROM outbox ORDER BY device_seq DESC')
        .all() as OutboxRow[];
      const count = (s: OutboxStatus) => rows.filter((r) => r.status === s).length;
      setData({ pending: count('pending'), sent: count('sent'), parked: count('parked'), rows });
    } catch {
      // Local DB unavailable (e.g. web test env) — keep last known empty state.
    }
  }, []);

  useEffect(() => {
    refresh();
  }, [refresh]);

  return { ...data, refresh };
}

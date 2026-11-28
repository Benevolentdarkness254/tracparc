// Sync orchestration. The outbox engines own the exactly-once / append-only
// guarantees; this layer only decides WHEN to flush (online, foreground,
// manual) and provides the two HTTP senders. It never mutates queue rows
// itself — drain()/drainGps() do that, preserving the tested invariants.
import NetInfo from '@react-native-community/netinfo';
import { AppState, type AppStateStatus } from 'react-native';
import { create } from 'zustand';
import { api, apiErrorMessage } from '../api/client';
import { openAppDatabase } from '../db/adapter';
import type { SqliteDatabase } from '../db/types';
import {
  drain,
  backoffAfter,
  type SendResult,
} from '../../../outbox';
import { drainGps, GpsHttpError, type GpsPing } from '../../../gps_outbox';

interface WireEvent {
  event_uuid: string;
  parcel_id: number;
  event_type: string;
  captured_at: string;
  payload: string;
}

interface SyncState {
  online: boolean;
  syncing: boolean;
  lastSyncedAt: string | null;
  sent: number;
  parked: number;
  setOnline: (v: boolean) => void;
  run: () => Promise<void>;
}

let db: SqliteDatabase | null = null;
function getDb(): SqliteDatabase {
  if (!db) db = openAppDatabase();
  return db;
}
let retryTimer: ReturnType<typeof setTimeout> | null = null;
let failures = 0;

export const useSyncStore = create<SyncState>((set, get) => ({
  online: true,
  syncing: false,
  lastSyncedAt: null,
  sent: 0,
  parked: 0,
  setOnline: (v) => set({ online: v }),

  run: async () => {
    if (get().syncing) return;
    const net = await NetInfo.fetch();
    if (!net.isConnected) {
      set({ online: false });
      return;
    }
    set({ online: true, syncing: true });
    try {
      const sendEvents = async (events: unknown[]): Promise<SendResult[]> => {
        const typed = events as WireEvent[];
        const { data } = await api.post<{ results: SendResult[] }>('/v1/events', {
          events: typed.map((e) => ({ ...e, parcel_id: Number(e.parcel_id) })),
        });
        return data.results ?? [];
      };
      const sendGps = async (positions: GpsPing[]): Promise<{ accepted: number }> => {
        try {
          const { data } = await api.post<{ accepted: number }>('/v1/positions', {
            positions,
          });
          return { accepted: data.accepted ?? 0 };
        } catch (err) {
          if (apiErrorMessage(err).startsWith('Request failed (4')) {
            const status = (err as { response?: { status?: number } }).response?.status ?? 400;
            throw new GpsHttpError(status, apiErrorMessage(err));
          }
          throw err;
        }
      };
      const events = await drain(getDb(), sendEvents);
      const gps = await drainGps(getDb(), sendGps);
      failures = 0;
      set((s) => ({
        syncing: false,
        lastSyncedAt: new Date().toISOString(),
        sent: s.sent + events.sent + gps.sent,
        parked: s.parked + events.parked + gps.parked,
      }));
    } catch {
      failures += 1;
      set({ syncing: false });
      if (retryTimer) clearTimeout(retryTimer);
      retryTimer = setTimeout(() => void get().run(), backoffAfter(failures));
    }
  },
}));

// Wire connectivity + foreground events to a sync attempt once. Safe to call
// from the root layout; guards against double-registration in Fast Refresh.
let started = false;
export function startSync(): void {
  if (started) return;
  started = true;
  const unsubscribe = NetInfo.addEventListener((state) => {
    useSyncStore.getState().setOnline(Boolean(state.isConnected));
    if (state.isConnected) void useSyncStore.getState().run();
  });
  const onForeground = (next: AppStateStatus) => {
    if (next === 'active') void useSyncStore.getState().run();
  };
  AppState.addEventListener('change', onForeground);
  void useSyncStore.getState().run();
  // Keep a reference so bundlers don't tree-shake the listener registrations.
  void unsubscribe;
}

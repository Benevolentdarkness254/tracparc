// The GPS producer — the one link that was missing from the tracking chain.
//
// Everything downstream of a fix already exists: the local queue
// (gps_outbox.captureGps), the flush (syncService → POST /v1/positions), the
// server's append-only vehicle_positions table and the map that draws it.
// What did not exist was the step that takes the phone's location and queues
// it, so the tracking map could only ever show the depot milestones.
//
// A fix belongs to the vehicle the crew member is ROSTERED on (ANCHOR D12),
// so the vehicle id comes from the server (GET /v1/vehicle/parcels), never
// from the device: a phone must not be able to claim a truck.
import { useCallback, useState } from 'react';
import * as Location from 'expo-location';
import { captureGps } from '../../../gps_outbox';
import { openAppDatabase } from '../../lib/db/adapter';
import type { SqliteDatabase } from '../../lib/db/types';

let db: SqliteDatabase | null = null;
function getDb(): SqliteDatabase {
  if (!db) db = openAppDatabase();
  return db;
}

export type PositionShareState = 'idle' | 'sharing' | 'saved' | 'error';

export function useVehiclePosition(vehicleId: number | null | undefined) {
  const [state, setState] = useState<PositionShareState>('idle');
  const [message, setMessage] = useState<string | null>(null);

  const share = useCallback(async (): Promise<boolean> => {
    if (!vehicleId) {
      setState('error');
      setMessage('You have no vehicle assigned, so there is no truck to attach a position to.');
      return false;
    }
    setState('sharing');
    setMessage(null);
    try {
      const permission = await Location.requestForegroundPermissionsAsync();
      if (permission.status !== 'granted') {
        setState('error');
        setMessage('Location permission is needed to share your position.');
        return false;
      }
      const position = await Location.getCurrentPositionAsync({
        accuracy: Location.Accuracy.Balanced,
      });
      // Queued locally first: a fix taken on the road must survive a dead
      // signal. Losing one only delays the map — it is telemetry, not
      // evidence (the custody log is the evidence).
      captureGps(getDb(), {
        vehicleId,
        lat: position.coords.latitude,
        lon: position.coords.longitude,
      });
      setState('saved');
      setMessage('Position saved on device — it uploads when you sync.');
      return true;
    } catch {
      setState('error');
      setMessage('Could not read your position. Try again.');
      return false;
    }
  }, [vehicleId]);

  return { share, state, message };
}

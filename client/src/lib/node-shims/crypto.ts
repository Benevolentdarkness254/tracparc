// Metro alias for `node:crypto` (see metro.config.js).
//
// The outbox engines (client/outbox.ts, client/gps_outbox.ts) are isomorphic:
// `node --test` runs them natively against the real node:crypto, while the RN
// bundle resolves this shim. Only randomUUID is needed — it is what makes every
// queued custody event carry a client-generated unique id, which is the
// guarantee that a retry after reconnect can never duplicate a record
// (ANCHOR: offline-tolerant, unique event ids).
//
// expo-crypto is the platform implementation; on web it maps to the browser's
// crypto.randomUUID, so the depot desk build gets the same guarantee.
import * as ExpoCrypto from 'expo-crypto';

export function randomUUID(): string {
  return ExpoCrypto.randomUUID();
}

export default { randomUUID };
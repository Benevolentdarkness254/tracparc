// Metro alias for `node:crypto`: `node --test` uses the real module while the RN bundle
// resolves this shim. Only randomUUID is needed — it gives every queued custody event a
// client-generated unique id, so a retry after reconnect can never duplicate (ANCHOR).
//
// expo-crypto is the platform implementation; on web it maps to the browser's crypto.randomUUID.
import * as ExpoCrypto from 'expo-crypto';

export function randomUUID(): string {
  return ExpoCrypto.randomUUID();
}

export default { randomUUID };
// Metro config — Expo default plus one deliberate alias.
//
// The outbox engines (client/outbox.ts, client/gps_outbox.ts) are isomorphic:
// they import node:crypto for randomUUID so `node --test` runs them natively.
// In the RN bundle we alias node:crypto to an expo-crypto shim. node:sqlite
// must NEVER reach the bundle — the engines take the structural SqliteDatabase
// interface and the app uses src/lib/db/adapter.ts; Node-only factories live
// in testdb.ts. If something imports node:sqlite, fail loudly here.
const {getDefaultConfig} = require('expo/metro-config');
const path = require('path');

const config = getDefaultConfig(__dirname);

// expo-sqlite's web build (wa-sqlite) imports a .wasm module. Metro must treat
// wasm as an asset so the web bundle resolves it — this is what lets the offline
// outbox run on the web depot desk as well as native.
config.resolver.assetExts.push('wasm');

const defaultResolveRequest = config.resolver.resolveRequest;
config.resolver.resolveRequest = (context, moduleName, platform) => {
  // Scope the node:crypto alias to the isomorphic outbox engines only, so we
  // don't accidentally redirect some other library's crypto import.
  const origin = context.originModulePath ?? '';
  const isEngine = /client\/(outbox|gps_outbox)\.ts$/.test(origin);
  if (moduleName === 'node:crypto' && isEngine) {
    return {
      type: 'sourceFile',
      filePath: path.resolve(__dirname, 'src/lib/node-shims/crypto.ts'),
    };
  }
  if (moduleName === 'node:sqlite') {
    throw new Error(
      'node:sqlite cannot be bundled for React Native. Use src/lib/db/adapter.ts (expo-sqlite); Node-only test factories live in testdb.ts.',
    );
  }
  if (defaultResolveRequest) {
    return defaultResolveRequest(context, moduleName, platform);
  }
  return context.resolveRequest(context, moduleName, platform);
};

module.exports = config;

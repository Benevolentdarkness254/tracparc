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

// expo-sqlite's web build uses a Web Worker + SharedArrayBuffer for the
// synchronous API the outbox engine consumes. Browsers only expose
// SharedArrayBuffer in a cross-origin-isolated context, so the dev server
// must send COOP/COEP. `credentialless` keeps third-party images (the map
// tiles) loadable; `require-corp` would block them.
const enhanceMiddleware = config.server.enhanceMiddleware;
config.server.enhanceMiddleware = (middleware, metroServer) => {
  const enhanced = enhanceMiddleware
    ? enhanceMiddleware(middleware, metroServer)
    : middleware;
  return (req, res, next) => {
    res.setHeader('Cross-Origin-Embedder-Policy', 'credentialless');
    res.setHeader('Cross-Origin-Opener-Policy', 'same-origin');
    return enhanced(req, res, next);
  };
};

// Expo's SPA history fallback serves index.html before the Metro middleware
// stack runs, so `enhanceMiddleware` above never sees the one response that
// establishes cross-origin isolation. Patch the Node response primitive as
// well, which covers the HTML document itself. This is development-server
// only; production hosting must send the same headers (see the expo-sqlite
// web setup notes).
const http = require('http');
const responseProto = http.ServerResponse.prototype;
if (!responseProto.__tracparcCoopHeaders) {
  const originalWriteHead = responseProto.writeHead;
  responseProto.writeHead = function patchedWriteHead(...args) {
    if (!this.headersSent) {
      this.setHeader('Cross-Origin-Embedder-Policy', 'credentialless');
      this.setHeader('Cross-Origin-Opener-Policy', 'same-origin');
    }
    return originalWriteHead.apply(this, args);
  };
  responseProto.__tracparcCoopHeaders = true;
}

module.exports = config;

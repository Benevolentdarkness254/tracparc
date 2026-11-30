// Jest for the RN app (jest-expo preset). The root-level engine tests
// (sync.test.ts, gps.test.ts) use node:test + node:sqlite and are run with
// `node --test`, NOT jest — roots is limited to src/ and app/ so jest never
// picks them up.
// jest-expo ships a moduleNameMapper of its own (react-native-vector-icons
// and friends). Spreading it keeps those mappings — a project-level
// moduleNameMapper REPLACES the preset's rather than merging with it.
const { moduleNameMapper: expoModuleNameMapper } = require('jest-expo/jest-preset');

module.exports = {
  preset: 'jest-expo',
  roots: ['<rootDir>/src', '<rootDir>/app'],
  // Expo UI components render through native adapters, which is markedly slower
  // under jest-expo when jest fans out to multiple workers. The default 5s
  // timeout caused intermittent timeouts on otherwise-passing screens.
  testTimeout: 15000,
  transformIgnorePatterns: [
    'node_modules/(?!((jest-)?react-native|@react-native(-community)?|expo[^/]*|@expo/.*|@expo-google-fonts/.*|react-navigation|@react-navigation/.*|@sentry/react-native|native-base|react-native-svg|react-native-paper|react-native-safe-area-context|react-native-screens|@shopify/flash-list|react-native-reanimated|react-native-worklets|react-native-gesture-handler|react-native-maps|react-native-qrcode-svg|@tanstack/.*|zustand|msw|standard-navigation)/)',
  ],
  moduleNameMapper: {
    ...expoModuleNameMapper,
    // react-native-maps is a native module with no JS fallback: without this
    // every suite that touches the component barrel dies on TurboModuleRegistry.
    // The stand-in is a plain View that keeps the map's testIDs.
    '^react-native-maps$': '<rootDir>/src/test/mocks/react-native-maps.tsx',
  },
};

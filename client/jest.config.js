// Jest for the RN app (jest-expo preset). The root-level engine tests
// (sync.test.ts, gps.test.ts) use node:test + node:sqlite and are run with
// `node --test`, NOT jest — roots is limited to src/ and app/ so jest never
// picks them up.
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
};

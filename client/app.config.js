// app.config.js — layers environment-specific config on top of app.json.
//
// The Mapbox native SDKs come from Mapbox's authenticated repositories, so the
// secret download token (sk.*, downloads:read) is read by the plugin from
// RNMAPBOX_MAPS_DOWNLOAD_TOKEN at prebuild: never committed, never bundled.
// The public token is a runtime EXPO_PUBLIC_* value read by lib/config/mapbox.
module.exports = ({ config }) => ({
  ...config,
  plugins: [...(config.plugins ?? []), '@rnmapbox/maps'],
});

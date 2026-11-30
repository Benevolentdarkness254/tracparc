// app.config.js — app.json keeps the static config; this file layers the
// environment-specific pieces on top of it.
//
// app.json cannot read environment variables, and the Android Google Maps key
// must never be committed, so the key is taken from the environment here.
//
// Without GOOGLE_MAPS_API_KEY the app still runs — Expo Go ships its own key,
// and iOS uses Apple Maps by default — but a standalone Android build needs a
// real key before the map renders anything.
module.exports = ({ config }) => ({
  ...config,
  plugins: [
    ...(config.plugins ?? []),
    [
      'react-native-maps',
      {
        androidGoogleMapsApiKey: process.env.GOOGLE_MAPS_API_KEY,
      },
    ],
  ],
});

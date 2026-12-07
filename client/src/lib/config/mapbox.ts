// Mapbox credentials. The public token is inlined into the bundle at build time
// (EXPO_PUBLIC_*), so it must stay a restricted pk.* token — never the secret
// sk.* download token, which is build-only and read by the config plugin.
import Mapbox from '@rnmapbox/maps';

const DEFAULT_STYLE_URL = 'mapbox://styles/mapbox/light-v11';

/** Public Mapbox token, or '' when the build has none. */
export const MAPBOX_ACCESS_TOKEN = process.env.EXPO_PUBLIC_MAPBOX_ACCESS_TOKEN ?? '';

/** True when a map can be rendered; false keeps the app usable without one. */
export const hasMapbox = MAPBOX_ACCESS_TOKEN.length > 0;

/** Style URL, overridable per deployment without a code change. */
export const MAPBOX_STYLE_URL =
  process.env.EXPO_PUBLIC_MAPBOX_STYLE_URL || DEFAULT_STYLE_URL;

if (hasMapbox) {
  Mapbox.setAccessToken(MAPBOX_ACCESS_TOKEN);
}

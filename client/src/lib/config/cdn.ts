// CDN support for remote assets (logos, illustrations, marketing images).
//
// The app ships with bundled copies of its brand assets (see ../assets) so a
// fresh install renders correctly offline — the core promise of TracPrac. The
// CDN is an OPTIONAL override: when EXPO_PUBLIC_CDN_BASE_URL is set, brand
// imagery is loaded from there instead of the bundle, so a rebrand can ship
// without an app-store release. When it is unset (the default), the bundled
// asset is used and nothing touches the network.
//
// Kept in its own module — mirroring lib/config/env.ts — so every consumer
// (the BrandLogo component, the splash, the login hero) resolves the SAME base
// URL and the same "is the CDN configured?" decision.
const DEFAULT_CDN_BASE_URL = '';

/** Normalised CDN base URL, or '' when no CDN is configured. */
export const CDN_BASE_URL = (
  process.env.EXPO_PUBLIC_CDN_BASE_URL ?? DEFAULT_CDN_BASE_URL
).replace(/\/+$/, '');

/** True when a CDN base URL is configured and assets should load remotely. */
export const hasCdn = CDN_BASE_URL.length > 0;

/**
 * Resolve a brand asset to a source for expo-image.
 *
 * - With a CDN configured: returns the remote URL `${CDN_BASE_URL}/${path}`.
 * - Without: returns the bundled `require()` module id.
 *
 * `cdnPath` is the path *under* the CDN base, e.g. 'brand/logo.png'.
 */
export function cdnAsset(cdnPath: string, bundled: number): string | number {
  return hasCdn ? `${CDN_BASE_URL}/${cdnPath.replace(/^\/+/, '')}` : bundled;
}

/** CDN-relative paths for the brand assets, kept beside the resolver. */
export const BRAND_ASSET_PATHS = {
  logo: 'brand/logo.png',
} as const;
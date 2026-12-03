// Optional CDN override for remote brand assets: bundled copies (../assets) keep a fresh
// install rendering offline; with EXPO_PUBLIC_CDN_BASE_URL set, imagery loads remotely so a
// rebrand ships without an app-store release. Its own module keeps base URL + decision shared.
const DEFAULT_CDN_BASE_URL = '';

/** Normalised CDN base URL, or '' when unset. */
export const CDN_BASE_URL = (
  process.env.EXPO_PUBLIC_CDN_BASE_URL ?? DEFAULT_CDN_BASE_URL
).replace(/\/+$/, '');

/** True when assets should load remotely. */
export const hasCdn = CDN_BASE_URL.length > 0;

/**
 * Resolve a brand asset for expo-image: the remote URL when a CDN is configured,
 * else the bundled `require()` module id. `cdnPath` sits under the CDN base.
 */
export function cdnAsset(cdnPath: string, bundled: number): string | number {
  return hasCdn ? `${CDN_BASE_URL}/${cdnPath.replace(/^\/+/, '')}` : bundled;
}

export const BRAND_ASSET_PATHS = {
  logo: 'brand/logo.png',
} as const;
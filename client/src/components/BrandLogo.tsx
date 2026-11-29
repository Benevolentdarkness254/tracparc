// BrandLogo — the TracPrac wordmark/logo, rendered with expo-image.
//
// Source resolution is delegated to lib/config/cdn: when EXPO_PUBLIC_CDN_BASE_URL
// is set the image loads from the CDN, otherwise the bundled asset is used. This
// keeps the offline-first guarantee (bundled by default) while allowing a CDN
// override without a code change or app-store release.
import React from 'react';
import { Image } from 'expo-image';
import { type StyleProp, type ImageStyle } from 'react-native';
import { cdnAsset, BRAND_ASSET_PATHS } from '../lib/config/cdn';
import { useResolvedBranding } from '../theme/BrandProvider';

// Bundled fallback (1024x687). Kept as a module id so Metro can resolve it.
const BUNDLED_LOGO = require('../../assets/logo.png');

export interface BrandLogoProps {
  /** Width in points; height is derived from the logo's aspect ratio. */
  width?: number;
  style?: StyleProp<ImageStyle>;
  /** Accessibility label; defaults to the product name. */
  accessibilityLabel?: string;
  testID?: string;
}

// Native aspect ratio of assets/logo.png (1024x687).
const LOGO_ASPECT = 1024 / 687;

export function BrandLogo({
  width = 160,
  style,
  accessibilityLabel = 'TracPrac',
  testID,
}: BrandLogoProps) {
  // Tenant logo (D9) wins; otherwise the CDN override; otherwise the bundle.
  const branding = useResolvedBranding();
  const source = branding.logo_url
    ? { uri: branding.logo_url }
    : cdnAsset(BRAND_ASSET_PATHS.logo, BUNDLED_LOGO);
  return (
    <Image
      testID={testID}
      source={source}
      style={[{ width, height: width / LOGO_ASPECT }, style]}
      contentFit="contain"
      accessibilityLabel={accessibilityLabel}
      priority="high"
      cachePolicy="memory-disk"
    />
  );
}
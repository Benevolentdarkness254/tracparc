// CDN-aware logo: tenant logo, else CDN override, else the bundled asset — the
// bundle stays the default so offline-first holds without a release.
import React from 'react';
import { Image } from 'expo-image';
import { type StyleProp, type ImageStyle } from 'react-native';
import { cdnAsset, BRAND_ASSET_PATHS } from '../lib/config/cdn';
import { useResolvedBranding } from '../theme/BrandProvider';

// Bundled fallback; a module id so Metro can resolve it.
const BUNDLED_LOGO = require('../../assets/logo.png');

export interface BrandLogoProps {
  width?: number;
  style?: StyleProp<ImageStyle>;
  accessibilityLabel?: string;
  testID?: string;
}

const LOGO_ASPECT = 1024 / 687;

export function BrandLogo({
  width = 160,
  style,
  accessibilityLabel = 'TracPrac',
  testID,
}: BrandLogoProps) {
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
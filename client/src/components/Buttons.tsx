// Solid sapphire CTA on @expo/ui; colours always come from the resolved theme.
//
// @expo/ui has no `loading` prop (busy = disabled + "Working…") and ignores
// `label` colour, so children carry the token style.
import React from 'react';
import { Platform } from 'react-native';
import { Button as ExpoButton, Host, Row, Text as ExpoText, type UniversalStyle } from '@expo/ui';
import { useTheme } from '../theme/ThemeProvider';
import { radius, spacing, type } from '../theme/tokens';

export interface ButtonProps {
  title: string;
  onPress?: () => void;
  disabled?: boolean;
  loading?: boolean;
  fullWidth?: boolean;
  testID?: string;
  style?: UniversalStyle;
}

type Variant = 'primary' | 'secondary' | 'danger';

function ActionButton({
  title,
  onPress,
  disabled,
  loading,
  fullWidth,
  testID,
  style,
  variant,
}: ButtonProps & { variant: Variant }) {
  const { colors, isDark } = useTheme();
  const inactive = !!disabled || !!loading;

  const palette = {
    primary: {
      background: colors.primaryContainer,
      foreground: colors.onPrimaryContainer,
      border: colors.primaryContainer,
    },
    secondary: {
      background: 'transparent',
      foreground: colors.onSurface,
      border: colors.outline,
    },
    danger: {
      background: colors.errorContainer,
      foreground: colors.onErrorContainer,
      border: colors.errorContainer,
    },
  }[variant];

  const buttonStyle: UniversalStyle = {
    height: 50,
    paddingHorizontal: spacing.lg,
    borderRadius: radius.base,
    backgroundColor: palette.background,
    borderWidth: variant === 'secondary' ? 1 : 0,
    borderColor: palette.border,
    ...(fullWidth ? { width: '100%' as const } : {}),
    ...(inactive ? { opacity: 0.5 } : {}),
    ...style,
  };

  const button = (
    <ExpoButton
      testID={testID}
      variant={variant === 'secondary' ? 'outlined' : 'filled'}
      onPress={onPress}
      disabled={inactive}
      style={buttonStyle}
    >
      <Row spacing={spacing.sm} alignment="center">
        <ExpoText
          textStyle={{
            color: palette.foreground,
            fontFamily: type.labelMd.fontFamily,
            fontSize: type.labelMd.fontSize,
            fontWeight: '500',
            lineHeight: type.labelMd.lineHeight,
          }}
        >
          {loading ? 'Working…' : title}
        </ExpoText>
      </Row>
    </ExpoButton>
  );

  // Web quirk: Host renders a <button> around ExpoButton's <button>, which
  // breaks hydration. Host is still required on native, so skip it on web only.
  if (Platform.OS === 'web') {
    return button;
  }

  return (
    <Host
      matchContents
      colorScheme={isDark ? 'dark' : 'light'}
      accessibilityRole="button"
      accessibilityLabel={title}
      accessibilityState={{ disabled: inactive, busy: !!loading }}
    >
      {button}
    </Host>
  );
}

export function PrimaryButton(props: ButtonProps) {
  return <ActionButton {...props} variant="primary" />;
}

export function SecondaryButton(props: ButtonProps) {
  return <ActionButton {...props} variant="secondary" />;
}

export function DangerButton(props: ButtonProps) {
  return <ActionButton {...props} variant="danger" />;
}

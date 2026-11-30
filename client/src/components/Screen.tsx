// Screen — safe-area canvas wrapper with optional AppBar, scroll body and a
// bottom action slot. AppBar — title + back chevron + right actions on a card
// surface with a 1px bottom border. Colors come from the resolved theme; page
// margins and the app-bar title adapt to the device breakpoint.
import React, { type ReactNode } from 'react';
import { ScrollView, StyleSheet, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Host, Row, Text as ExpoText } from '@expo/ui';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { useTheme } from '../theme/ThemeProvider';
import { radius, spacing, type } from '../theme/tokens';
import { useResponsive } from '../theme/responsive';
import { AccountAvatar } from '../features/account/AccountAvatar';

export interface AppBarProps {
  title: string;
  onBack?: () => void;
  right?: ReactNode;
  testID?: string;
}

export function AppBar({ title, onBack, right, testID }: AppBarProps) {
  const { colors, isDark } = useTheme();
  const { outerMargin, isMobile } = useResponsive();
  return (
    <View
      testID={testID}
      style={[
        styles.bar,
        {
          backgroundColor: colors.card,
          borderBottomColor: colors.outlineVariant,
          paddingHorizontal: outerMargin,
          // Extra vertical rhythm: the audit found screen text hugging the
          // card surface / AppBar too tightly, so the AppBar gets a slightly
          // taller hit area and a hair more breathing room.
          paddingVertical: spacing.md,
        },
      ]}
    >
      {onBack ? (
        <TouchableOpacity
          testID={testID ? `${testID}-back` : 'appbar-back'}
          accessibilityRole="button"
          accessibilityLabel="Go back"
          onPress={onBack}
          style={styles.back}
          hitSlop={8}
        >
          <MaterialCommunityIcons name="chevron-left" size={24} color={colors.onSurface} />
        </TouchableOpacity>
      ) : (
        <View style={styles.backSpacer} />
      )}
      <Host matchContents colorScheme={isDark ? 'dark' : 'light'} style={styles.titleHost}>
        <Row alignment="center" spacing={spacing.sm}>
          <ExpoText
            numberOfLines={1}
            textStyle={{
              color: colors.onSurface,
              fontFamily: type.headlineMd.fontFamily,
              fontSize: isMobile ? type.headlineSm.fontSize : type.headlineMd.fontSize,
              fontWeight: '600',
              lineHeight: isMobile ? type.headlineSm.lineHeight : type.headlineMd.lineHeight,
            }}
          >
            {title}
          </ExpoText>
        </Row>
      </Host>
      <View style={styles.right}>{right}</View>
      {/* The avatar is the account door. Every screen with an app bar shows
          it, so who you are — and the way out (sign out) and the way to report
          a technical problem — is always one tap away, not only on Home. */}
      <AccountAvatar testID="appbar-avatar" />
    </View>
  );
}

export interface ScreenProps {
  children: ReactNode;
  title?: string;
  onBack?: () => void;
  right?: ReactNode;
  scroll?: boolean;
  footer?: ReactNode;
  padded?: boolean;
  testID?: string;
}

export function Screen({
  children,
  title,
  onBack,
  right,
  scroll = true,
  footer,
  padded = true,
  testID,
}: ScreenProps) {
  const { colors } = useTheme();
  const { outerMargin, contentMaxWidth } = useResponsive();
  const body = (
    <View
      style={[
        styles.body,
        padded && { paddingHorizontal: outerMargin, paddingVertical: spacing.lg },
        contentMaxWidth ? styles.centered : undefined,
      ]}
    >
      <View style={[styles.bodyInner, contentMaxWidth ? { maxWidth: contentMaxWidth } : undefined]}>
        {children}
      </View>
    </View>
  );
  return (
    <SafeAreaView
      testID={testID}
      edges={['top', 'left', 'right']}
      style={[styles.screen, { backgroundColor: colors.background }]}
    >
      {title ? <AppBar title={title} onBack={onBack} right={right} /> : null}
      {scroll ? (
        <ScrollView
          style={styles.flex}
          contentContainerStyle={styles.scrollContent}
          keyboardShouldPersistTaps="handled"
        >
          {body}
        </ScrollView>
      ) : (
        <View style={styles.flex}>{body}</View>
      )}
      {footer ? (
        <View
          style={[
            styles.footer,
            { backgroundColor: colors.card, borderTopColor: colors.outlineVariant, paddingHorizontal: outerMargin },
          ]}
        >
          {footer}
        </View>
      ) : null}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  flex: { flex: 1 },
  body: { flexGrow: 1 },
  bodyInner: { width: '100%' },
  centered: { alignItems: 'center' },
  scrollContent: { flexGrow: 1 },
  bar: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: spacing.sm,
    borderBottomWidth: 1,
    minHeight: 52,
  },
  back: { padding: spacing.xs, marginLeft: -spacing.xs },
  backSpacer: { width: 32 },
  titleHost: { flex: 1, minWidth: 0, overflow: 'hidden' },
  right: { marginLeft: 'auto', flexShrink: 0, flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  footer: {
    borderTopWidth: 1,
    paddingVertical: spacing.md,
    borderTopLeftRadius: radius.lg,
    borderTopRightRadius: radius.lg,
  },
});

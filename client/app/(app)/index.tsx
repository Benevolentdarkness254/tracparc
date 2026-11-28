// Role-aware home. A time-of-day greeting banner replaces the old "signed in
// as" hero, followed by a responsive quick-action grid (1 column on phones, 2
// on tablet, 3 on desktop). Account/SACCO stay as a compact line for support
// and test automation. Theme toggle lives in the header as a single icon.
import React from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Host, Row, Text as ExpoText } from '@expo/ui';
import { useRouter } from 'expo-router';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import {
  Screen,
  SecondaryButton,
  ThemeToggle,
  itemsForRole,
  type AppRole,
} from '../../src/components';
import { useTheme } from '../../src/theme/ThemeProvider';
import { radius, spacing, type } from '../../src/theme/tokens';
import { useResponsive } from '../../src/theme/responsive';
import { useAuthStore } from '../../src/lib/auth/authStore';
import { useSyncStore } from '../../src/lib/sync/syncService';

const ROLE_LABELS: Record<string, string> = {
  sender: 'Sender',
  recipient: 'Recipient',
  depot_handler: 'Depot handler',
  vehicle_crew: 'Vehicle crew',
  parcel_ops_manager: 'Operations manager',
  observer: 'Observer',
  tech_admin: 'Administrator',
};

function greeting(): string {
  const hour = new Date().getHours();
  if (hour < 12) return 'Good morning';
  if (hour < 17) return 'Good afternoon';
  return 'Good evening';
}

function primaryRoute(role: string): string {
  switch (role) {
    case 'parcel_ops_manager':
    case 'observer':
      return '/analytics';
    case 'depot_handler':
    case 'vehicle_crew':
      return '/custody';
    default:
      return '/parcels';
  }
}

export default function Home() {
  const router = useRouter();
  const { colors, isDark } = useTheme();
  const { columns } = useResponsive();
  const identity = useAuthStore((s) => s.identity);
  const clear = useAuthStore((s) => s.clear);
  const synced = useSyncStore((s) => s.lastSyncedAt);

  const role = identity?.role ?? 'sender';
  const shortcuts = itemsForRole(role as AppRole);

  return (
    <Screen title="Home" testID="home-screen" right={<ThemeToggle testID="home-theme" />}>
      {/* Solid brand banner — time-of-day greeting, no translucent or gradient layers. */}
      <Host
        colorScheme={isDark ? 'dark' : 'light'}
        style={[styles.hero, { backgroundColor: colors.primaryContainer, borderRadius: radius.lg }]}
      >
        <Row alignment="center" spacing={spacing.md}>
          <View style={[styles.heroMark, { backgroundColor: colors.tertiary }]}>
            <MaterialCommunityIcons name="shield-check-outline" size={26} color={colors.onTertiary} />
          </View>
          <View style={styles.heroText}>
            <ExpoText
              numberOfLines={1}
              textStyle={{
                color: colors.onPrimaryContainer,
                fontFamily: type.headlineLg.fontFamily,
                fontSize: type.headlineLg.fontSize,
                fontWeight: '700',
                lineHeight: type.headlineLg.lineHeight,
              }}
            >
              {greeting()}
            </ExpoText>
            <ExpoText
              numberOfLines={1}
              textStyle={{
                color: colors.onPrimaryContainer,
                fontFamily: type.bodyMd.fontFamily,
                fontSize: type.bodyMd.fontSize,
                fontWeight: '500',
              }}
            >
              {ROLE_LABELS[role] ?? role}
            </ExpoText>
            <ExpoText
              numberOfLines={1}
              textStyle={{
                color: colors.onPrimaryContainer,
                fontFamily: type.bodySm.fontFamily,
                fontSize: type.bodySm.fontSize,
              }}
            >
              {synced ? `Last synced ${new Date(synced).toLocaleTimeString()}` : 'Offline queue ready'}
            </ExpoText>
          </View>
        </Row>
      </Host>

      {/* Compact identity strip — keeps support/test hooks without a whole card. */}
      <View style={styles.accountStrip}>
        <Text testID="home-user" numberOfLines={1} style={[type.labelSm, { color: colors.onSurfaceVariant }]}>
          Account {identity?.userId ?? '—'}
        </Text>
        <Text testID="home-sacco" numberOfLines={1} style={[type.labelSm, { color: colors.onSurfaceVariant }]}>
          SACCO {identity?.saccoId ?? '—'}
        </Text>
      </View>

      {/* Responsive quick actions — the same role-driven NAV_ITEMS as the shell. */}
      <Host matchContents colorScheme={isDark ? 'dark' : 'light'}>
        <ExpoText
          textStyle={{
            color: colors.onSurface,
            fontFamily: type.headlineSm.fontFamily,
            fontSize: type.headlineSm.fontSize,
            fontWeight: '600',
            lineHeight: type.headlineSm.lineHeight,
          }}
        >
          Your workspace
        </ExpoText>
      </Host>
      <View style={[styles.grid, { marginTop: spacing.sm }]}>
        {shortcuts.map((item) => {
          const primary = item.route === primaryRoute(role);
          return (
            <TouchableOpacity
              key={item.key}
              testID={primary ? 'home-primary-route' : `home-shortcut-${item.key}`}
              accessibilityRole="button"
              accessibilityLabel={item.label}
              onPress={() => router.push(item.route as never)}
              style={[
                styles.shortcut,
                {
                  backgroundColor: colors.card,
                  borderColor: primary ? colors.primary : colors.outlineVariant,
                  borderWidth: primary ? 2 : 1,
                  // Leave room for the flex gap so multi-column rows never overflow.
                  width: columns === 1 ? '100%' : `${100 / columns - 2}%`,
                },
              ]}
            >
              <View style={[styles.shortcutIcon, { backgroundColor: colors.secondaryContainer }]}>
                <MaterialCommunityIcons
                  name={item.icon as never}
                  size={22}
                  color={primary ? colors.primary : colors.onSecondaryContainer}
                />
              </View>
              <Host matchContents colorScheme={isDark ? 'dark' : 'light'}>
                <ExpoText
                  numberOfLines={2}
                  textStyle={{
                    color: colors.onSurface,
                    fontFamily: type.labelMd.fontFamily,
                    fontSize: type.labelMd.fontSize,
                    fontWeight: '600',
                  }}
                >
                  {item.label}
                </ExpoText>
              </Host>
            </TouchableOpacity>
          );
        })}
      </View>

      <View style={{ marginTop: spacing.lg, marginBottom: spacing.xl }}>
        <SecondaryButton title="Sign out" onPress={() => void clear()} fullWidth testID="home-signout" />
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  hero: { padding: spacing.lg },
  heroMark: {
    width: 48,
    height: 48,
    borderRadius: radius.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  heroText: { flex: 1, minWidth: 0 },
  accountStrip: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.md,
    marginTop: spacing.sm,
  },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  shortcut: {
    borderRadius: radius.base,
    padding: spacing.md,
    minHeight: 88,
    justifyContent: 'space-between',
  },
  shortcutIcon: {
    width: 40,
    height: 40,
    borderRadius: radius.base,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: spacing.sm,
  },
});

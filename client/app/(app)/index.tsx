// Role-aware home. A time-of-day greeting banner replaces the old "signed in
// as" hero, followed by a responsive quick-action grid (1 column on phones, 2
// on tablet, 3 on desktop). Account/SACCO stay as a compact line for support
// and test automation. Theme toggle lives in the header as a single icon.
//
// Administrators get one more section above the workspace: the admin tiles
// answer "what is waiting for me" at a glance (issue reports, registry
// conflicts, configured domains, last import), and each tile is the door into
// the screen that does the work.
import React from 'react';
import { StyleSheet, Text, TouchableOpacity, View, type ViewStyle } from 'react-native';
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
import { AccountAvatar } from '../../src/features/account/AccountAvatar';
import { useProfile } from '../../src/features/account/useProfile';
import { useConfigState, useConflicts } from '../../src/features/registry/useRegistry';
import { roleLabel } from '../../src/lib/roleLabels';
import type { ConfigStateRow } from '../../src/lib/api/endpoints';
import { relativeAge, useIssueReports } from '../../src/features/admin/useIssueReports';

const ADMIN_ROLES = ['tech_admin', 'parcel_ops_manager'];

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
    case 'tech_admin':
      // The registry overview is the administrator's front door; the issue
      // queue is the tile beside it, not the landing card.
      return '/registry';
    case 'depot_handler':
    case 'vehicle_crew':
      return '/custody';
    default:
      return '/parcels';
  }
}

// Grid items grow to fill the row instead of taking a fixed share of it: the
// old percentage left a void on wide screens whenever the row held one card
// (a lone administrator card sat at ~31% of the width). Phones still show one
// card per row.
function gridItem(columns: number): ViewStyle {
  return {
    flexGrow: 1,
    flexBasis: columns === 1 ? '100%' : 200,
    maxWidth: '100%',
  };
}

// The newest import across every configured domain: the administrator cares
// when the reference data was last refreshed, not when each domain was.
function newestImportAt(rows: ConfigStateRow[] | undefined): string | null {
  if (!rows) return null;
  return rows.reduce<string | null>((newest, row) => {
    const at = row.last_import_at;
    if (!at) return newest;
    if (!newest) return at;
    return Date.parse(at) > Date.parse(newest) ? at : newest;
  }, null);
}

interface AdminTile {
  key: string;
  icon: string;
  label: string;
  value: string;
  sub: string;
  route: string;
}

function AdminDashboard() {
  const router = useRouter();
  const { colors } = useTheme();
  const { columns } = useResponsive();
  const reports = useIssueReports();
  const conflicts = useConflicts();
  const configState = useConfigState();

  const reportCount = reports.data?.length ?? 0;
  // The conflicts endpoint groups by domain, so the count the administrator
  // wants is the number of individual conflicts, not the number of domains
  // that happen to hold one.
  const conflictCount =
    conflicts.data?.reduce((sum, entry) => sum + (entry.conflicts?.length ?? 0), 0) ?? 0;
  const domainCount = configState.data?.length ?? 0;
  const lastImport = newestImportAt(configState.data);

  // A failed query must not take the dashboard down: the tile shows what is
  // known ("—") and the rest of the home keeps working.
  const tiles: AdminTile[] = [
    {
      key: 'issues',
      icon: 'bug-outline',
      label: 'Issue reports',
      value: reports.isError ? '—' : String(reportCount),
      sub: reports.isError
        ? 'could not load'
        : reportCount === 0
          ? 'none filed'
          : `${reportCount} filed by users`,
      route: '/admin/issues',
    },
    {
      key: 'conflicts',
      icon: 'source-merge',
      label: 'Registry conflicts',
      value: conflicts.isError ? '—' : String(conflictCount),
      sub: conflicts.isError ? 'could not load' : conflictCount === 0 ? 'none pending' : 'need review',
      route: '/registry/conflicts',
    },
    {
      key: 'domains',
      icon: 'database-outline',
      label: 'Reference data',
      value: configState.isError ? '—' : String(domainCount),
      sub: configState.isError
        ? 'could not load'
        : domainCount === 0
          ? 'none configured'
          : `${domainCount} domains configured`,
      route: '/registry',
    },
    {
      key: 'import',
      icon: 'history',
      label: 'Last import',
      value: lastImport ? relativeAge(lastImport) : '—',
      sub: lastImport ? 'since the last registry import' : 'no import recorded',
      route: '/registry/history',
    },
  ];

  return (
    <View style={styles.section}>
      <Text
        style={[
          type.headlineSm,
          { color: colors.onSurface, fontWeight: '600' },
        ]}
      >
        Administration
      </Text>
      <View style={[styles.grid, { marginTop: spacing.md }]}>
        {tiles.map((tile) => (
          <TouchableOpacity
            key={tile.key}
            testID={`admin-tile-${tile.key}`}
            accessibilityRole="button"
            accessibilityLabel={tile.label}
            onPress={() => router.push(tile.route as never)}
            style={[
              styles.tile,
              gridItem(columns),
              { backgroundColor: colors.card, borderColor: colors.outlineVariant },
            ]}
          >
            <View style={[styles.tileIcon, { backgroundColor: colors.secondaryContainer }]}>
              <MaterialCommunityIcons
                name={tile.icon as never}
                size={22}
                color={colors.onSecondaryContainer}
              />
            </View>
            <Text style={[type.labelMd, { color: colors.onSurface }]}>{tile.label}</Text>
            <Text
              testID={`admin-tile-${tile.key}-value`}
              style={[type.headlineLg, { color: colors.primary }]}
            >
              {tile.value}
            </Text>
            <Text style={[type.bodySm, { color: colors.onSurfaceVariant }]}>{tile.sub}</Text>
          </TouchableOpacity>
        ))}
      </View>
    </View>
  );
}

export default function Home() {
  const router = useRouter();
  const { colors, isDark } = useTheme();
  const { columns } = useResponsive();
  const identity = useAuthStore((s) => s.identity);
  const clear = useAuthStore((s) => s.clear);
  const synced = useSyncStore((s) => s.lastSyncedAt);
  const profile = useProfile();

  const role = identity?.role ?? 'customer';
  const shortcuts = itemsForRole(role as AppRole);
  const isAdmin = ADMIN_ROLES.includes(role);

  return (
    <Screen title="Home" testID="home-screen" right={<ThemeToggle testID="home-theme" />}>
      {/* One composed column: without it the home hugged the left edge on a
          desktop browser and the page read as a broken layout. */}
      <View style={styles.contentColumn}>
        {/* Quiet brand banner — a calm tinted surface with one solid accent
            chip. A full-width saturated blue slab read as an alarm banner, not
            a greeting; the sapphire is reserved for the actions the user
            actually takes. */}
        <Host
          colorScheme={isDark ? 'dark' : 'light'}
          style={[
            styles.hero,
            {
              backgroundColor: colors.secondaryContainer,
              borderColor: colors.outlineVariant,
              borderRadius: radius.lg,
            },
          ]}
        >
          <Row alignment="center" spacing={spacing.md}>
            <View style={[styles.heroMark, { backgroundColor: colors.primary }]}>
              <MaterialCommunityIcons name="shield-check-outline" size={26} color={colors.onPrimary} />
            </View>
            <View style={styles.heroText}>
              <ExpoText
                numberOfLines={1}
                textStyle={{
                  color: colors.onSecondaryContainer,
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
                  color: colors.onSecondaryContainer,
                  fontFamily: type.bodyMd.fontFamily,
                  fontSize: type.bodyMd.fontSize,
                  fontWeight: '500',
                }}
              >
                {roleLabel(role)}
              </ExpoText>
              <ExpoText
                numberOfLines={1}
                textStyle={{
                  color: colors.onSecondaryContainer,
                  fontFamily: type.bodySm.fontFamily,
                  fontSize: type.bodySm.fontSize,
                }}
              >
                {synced ? `Last synced ${new Date(synced).toLocaleTimeString()}` : 'Offline queue ready'}
              </ExpoText>
            </View>
          </Row>
        </Host>

        {/* Identity card — the avatar opens the account (details, sign out,
            report an issue) and keeps the support hooks visible. */}
        <View
          style={[
            styles.accountStrip,
            { backgroundColor: colors.card, borderColor: colors.outlineVariant },
          ]}
        >
          <AccountAvatar size={44} testID="home-avatar" />
          <View style={styles.accountText}>
            <Text testID="home-user" numberOfLines={1} style={[type.labelMd, { color: colors.onSurface }]}>
              {profile.data?.name ?? `Account ${identity?.userId ?? '—'}`}
            </Text>
            <Text testID="home-sacco" numberOfLines={1} style={[type.labelSm, { color: colors.onSurfaceVariant }]}>
              SACCO {identity?.saccoId ?? '—'} · {roleLabel(role)}
            </Text>
          </View>
        </View>

        {/* The administrator's own work, above the generic workspace. */}
        {isAdmin ? <AdminDashboard /> : null}

        {/* Responsive quick actions — the same role-driven NAV_ITEMS as the shell. */}
        <View style={styles.workspaceHeading}>
          <Host matchContents colorScheme={isDark ? 'dark' : 'light'}>
            <ExpoText
              textStyle={{
                color: colors.onSurface,
                fontFamily: type.headlineSm.fontFamily,
                fontSize: type.headlineSm.fontSize,
                fontWeight: '600',
              }}
            >
              Your workspace
            </ExpoText>
          </Host>
        </View>
        <View style={[styles.grid, { marginTop: spacing.md }]}>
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
                  gridItem(columns),
                  {
                    backgroundColor: colors.card,
                    borderColor: primary ? colors.primary : colors.outlineVariant,
                    borderWidth: primary ? 2 : 1,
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
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  contentColumn: { maxWidth: 960, width: '100%', alignSelf: 'center' },
  hero: {
    padding: spacing.lg,
    borderWidth: 1,
  },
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
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: spacing.md,
    marginTop: spacing.sm,
    padding: spacing.md,
    borderRadius: radius.base,
    borderWidth: 1,
  },
  accountText: { flex: 1, minWidth: 0 },
  section: { marginTop: spacing.lg },
  workspaceHeading: { marginTop: spacing.lg },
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
  tile: {
    borderRadius: radius.base,
    borderWidth: 1,
    padding: spacing.md,
    minHeight: 120,
    gap: spacing.xs,
  },
  tileIcon: {
    width: 40,
    height: 40,
    borderRadius: radius.base,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: spacing.xs,
  },
});

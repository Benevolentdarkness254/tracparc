// Role-aware navigation. Customers get parcels/notifications/loyalty/complaints;
// depot + crew get capture/parcels/outbox/rates; ops get home/complaints/CRM/
// analytics/rates; observers are analytics-only (ANCHOR §8). Layout is width-
// driven: bottom TabBar on phones, left NavRail on tablets/desktop (on BOTH
// platforms). Active items use the solid sapphire brand fill, not a grey highlight.
import React from 'react';
import {
  View,
  TouchableOpacity,
  ScrollView,
  StyleSheet,
} from 'react-native';
import { Host, Row, Text as ExpoText } from '@expo/ui';
import { usePathname, useRouter } from 'expo-router';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { useTheme } from '../theme/ThemeProvider';
import { radius, spacing, type } from '../theme/tokens';
import { useResponsive } from '../theme/responsive';

export type AppRole =
  | 'customer'
  | 'sender' // legacy claim on pre-D17 tokens; means the same as customer
  | 'recipient' // legacy claim on pre-D17 tokens
  | 'depot_handler'
  | 'vehicle_crew'
  | 'parcel_ops_manager'
  | 'observer'
  | 'tech_admin';

export interface NavItem {
  key: string;
  label: string;
  icon: string;
  route: string;
  roles: AppRole[];
}

// A customer is one person, not two: they send and receive through the same
// account (D17). sender/recipient stay listed only so a token minted before
// the role existed still gets the customer tabs.
const CUSTOMER: AppRole[] = ['customer', 'sender', 'recipient'];
const DEPOT: AppRole[] = ['depot_handler', 'vehicle_crew'];
const DEPOT_HANDLER: AppRole[] = ['depot_handler'];
const DEPOT_MANAGER: AppRole[] = ['depot_handler', 'parcel_ops_manager'];
const OPS: AppRole[] = ['parcel_ops_manager'];
const OBSERVER: AppRole[] = ['observer'];
// The technical administrator reads the registry and the issue queue. It is
// kept apart from OPS on purpose: an administrator is not an operations
// manager and must not inherit the CRM, rates or analytics screens.
const TECH_ADMIN: AppRole[] = ['tech_admin'];

export const NAV_ITEMS: NavItem[] = [
  // Home is now reachable by every non-observer role: customers, depot
  // handlers/crew, ops and the technical administrator — previously it was
  // OPS-only and interim roles had no dashboard landing tab.
  { key: 'home', label: 'Home', icon: 'view-dashboard-outline', route: '/', roles: [...CUSTOMER, ...DEPOT, ...OPS, ...TECH_ADMIN] },
  { key: 'parcels', label: 'Parcels', icon: 'package-variant-closed', route: '/parcels', roles: [...CUSTOMER, ...DEPOT] },
  { key: 'capture', label: 'Capture', icon: 'qrcode-scan', route: '/custody', roles: DEPOT },
  // Crew roster ↔ vehicle assignments: the depot decides who drives what.
  { key: 'crew', label: 'Crew', icon: 'account-group-outline', route: '/crew', roles: DEPOT_MANAGER },
  { key: 'notifications', label: 'Alerts', icon: 'bell-outline', route: '/notifications', roles: CUSTOMER },
  { key: 'loyalty', label: 'Loyalty', icon: 'star-outline', route: '/loyalty', roles: CUSTOMER },
  // Complaints is three different screens behind one tab: customers raise and
  // track their own tickets, the ops manager runs the queue and delegates, and
  // the depot handler resolves the tickets assigned to them (ANCHOR §13 vi).
  { key: 'complaints', label: 'Complaints', icon: 'ticket-outline', route: '/complaints', roles: [...CUSTOMER, ...OPS, ...DEPOT_HANDLER] },
  // Outbox tab removed (19 Nov 2026): connectivity is a global banner
  // ("Offline — queue"), the queue is not a stand-alone screen anymore.
  { key: 'rates', label: 'Rates', icon: 'currency-usd', route: '/rates', roles: [...DEPOT, ...OPS] },
  { key: 'crm', label: 'CRM', icon: 'account-group-outline', route: '/crm', roles: OPS },
  { key: 'analytics', label: 'Analytics', icon: 'chart-bar', route: '/analytics', roles: [...OPS, ...OBSERVER] },
  { key: 'registry', label: 'Registry', icon: 'database-cog-outline', route: '/registry', roles: ['parcel_ops_manager', 'tech_admin'] },
  // The technical queue sits next to the registry so the administrator's
  // items stay together: the registry administers the reference data, this
  // is the technical work the users reported.
  { key: 'issues', label: 'Issues', icon: 'bug-outline', route: '/admin/issues', roles: ['tech_admin', 'parcel_ops_manager'] },
  // Staff onboarding (D19): the ops manager invites their own SACCO's staff and
  // edits the public profile; the tech admin does the same for any SACCO. It is
  // kept off the depot/crew tabs on purpose — authority is not self-served.
  { key: 'staff', label: 'Staff', icon: 'account-plus-outline', route: '/admin/staff', roles: ['parcel_ops_manager', 'tech_admin'] },
];

export function itemsForRole(role: AppRole): NavItem[] {
  return NAV_ITEMS.filter((item) => item.roles.includes(role));
}

function NavButton({
  item,
  active,
  onPress,
  rail,
}: {
  item: NavItem;
  active: boolean;
  onPress: () => void;
  rail: boolean;
}) {
  const { colors, isDark } = useTheme();
  const tint = active ? colors.onPrimaryContainer : colors.onSurfaceVariant;
  return (
    <TouchableOpacity
      testID={`nav-${item.key}`}
      onPress={onPress}
      accessibilityRole="tab"
      accessibilityLabel={item.label}
      accessibilityState={{ selected: active }}
      style={[
        rail ? styles.railItem : styles.tabItem,
        {
          backgroundColor: active ? colors.primaryContainer : 'transparent',
          borderLeftWidth: rail && active ? 3 : 0,
          borderLeftColor: active ? colors.primary : 'transparent',
        },
      ]}
    >
      <MaterialCommunityIcons name={item.icon as never} size={rail ? 22 : 20} color={tint} />
      <Host matchContents colorScheme={isDark ? 'dark' : 'light'}>
        <Row alignment="center">
          <ExpoText
            numberOfLines={rail ? undefined : 1}
            textStyle={{
              color: tint,
              fontFamily: rail ? type.labelMd.fontFamily : type.labelSm.fontFamily,
              fontSize: rail ? type.labelMd.fontSize : 11,
              fontWeight: active ? '600' : '500',
              lineHeight: rail ? type.labelMd.lineHeight : type.labelSm.lineHeight,
            }}
          >
            {item.label}
          </ExpoText>
        </Row>
      </Host>
    </TouchableOpacity>
  );
}

export function AppNavigation({ role, testID }: { role: AppRole; testID?: string }) {
  const pathname = usePathname();
  const router = useRouter();
  const { colors } = useTheme();
  const { isMobile } = useResponsive();
  const items = itemsForRole(role);
  const isActive = (route: string) =>
    route === '/' ? pathname === '/' || pathname === '/home' : pathname === route || pathname.startsWith(`${route}/`);

  if (items.length === 0) return null;

  if (!isMobile) {
    return (
      <View
        testID={testID}
        style={[styles.rail, { backgroundColor: colors.card, borderRightColor: colors.outlineVariant }]}
      >
        <ScrollView>
          {items.map((item) => (
            <NavButton
              key={item.key}
              item={item}
              active={isActive(item.route)}
              onPress={() => router.push(item.route as never)}
              rail
            />
          ))}
        </ScrollView>
      </View>
    );
  }

  return (
    <View
      testID={testID}
      style={[styles.tabBar, { backgroundColor: colors.card, borderTopColor: colors.outlineVariant }]}
    >
      {items.map((item) => (
        <NavButton
          key={item.key}
          item={item}
          active={isActive(item.route)}
          onPress={() => router.push(item.route as never)}
          rail={false}
        />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  tabBar: {
    flexDirection: 'row',
    borderTopWidth: 1,
    paddingBottom: spacing.sm,
    paddingTop: spacing.xs,
  },
  tabItem: {
    flex: 1,
    minWidth: 0,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 2,
    minHeight: 56,
    borderRadius: radius.base,
    marginHorizontal: 1,
    paddingHorizontal: 2,
    paddingVertical: spacing.xs,
  },
  rail: {
    width: 160,
    borderRightWidth: 1,
    paddingVertical: spacing.md,
    paddingHorizontal: spacing.sm,
  },
  railItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    minHeight: 48,
    paddingHorizontal: spacing.sm,
    borderRadius: radius.base,
  },
});

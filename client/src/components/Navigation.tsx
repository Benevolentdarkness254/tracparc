// Role-aware nav: bottom TabBar on phones, left NavRail on tablets/desktop.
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
  | 'sender'
  | 'recipient'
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

// sender/recipient are legacy pre-D17 claims that still map to customer.
const CUSTOMER: AppRole[] = ['customer', 'sender', 'recipient'];
const DEPOT: AppRole[] = ['depot_handler', 'vehicle_crew'];
const DEPOT_HANDLER: AppRole[] = ['depot_handler'];
const DEPOT_MANAGER: AppRole[] = ['depot_handler', 'parcel_ops_manager'];
const OPS: AppRole[] = ['parcel_ops_manager'];
const OBSERVER: AppRole[] = ['observer'];
// tech_admin must not inherit OPS screens (CRM, rates, analytics).
const TECH_ADMIN: AppRole[] = ['tech_admin'];

export const NAV_ITEMS: NavItem[] = [
  { key: 'home', label: 'Home', icon: 'view-dashboard-outline', route: '/', roles: [...CUSTOMER, ...DEPOT, ...OPS, ...TECH_ADMIN] },
  { key: 'parcels', label: 'Parcels', icon: 'package-variant-closed', route: '/parcels', roles: [...CUSTOMER, ...DEPOT] },
  { key: 'capture', label: 'Capture', icon: 'qrcode-scan', route: '/custody', roles: DEPOT },
  { key: 'crew', label: 'Crew', icon: 'account-group-outline', route: '/crew', roles: DEPOT_MANAGER },
  { key: 'notifications', label: 'Alerts', icon: 'bell-outline', route: '/notifications', roles: CUSTOMER },
  { key: 'loyalty', label: 'Loyalty', icon: 'star-outline', route: '/loyalty', roles: CUSTOMER },
  // One tab, three screens: customer raises, ops runs the queue, depot resolves.
  { key: 'complaints', label: 'Complaints', icon: 'ticket-outline', route: '/complaints', roles: [...CUSTOMER, ...OPS, ...DEPOT_HANDLER] },
  { key: 'rates', label: 'Rates', icon: 'currency-usd', route: '/rates', roles: [...DEPOT, ...OPS] },
  { key: 'crm', label: 'CRM', icon: 'account-group-outline', route: '/crm', roles: OPS },
  { key: 'analytics', label: 'Analytics', icon: 'chart-bar', route: '/analytics', roles: [...OPS, ...OBSERVER] },
  { key: 'registry', label: 'Registry', icon: 'database-cog-outline', route: '/registry', roles: ['parcel_ops_manager', 'tech_admin'] },
  { key: 'issues', label: 'Issues', icon: 'bug-outline', route: '/admin/issues', roles: ['tech_admin', 'parcel_ops_manager'] },
  { key: 'staff', label: 'Staff', icon: 'account-plus-outline', route: '/admin/staff', roles: ['parcel_ops_manager', 'tech_admin'] },
  // The roster (D24): an ops manager sees its own SACCO, a tech admin any.
  { key: 'people', label: 'People', icon: 'account-multiple-outline', route: '/admin/people', roles: ['parcel_ops_manager', 'tech_admin'] },
  // Onboarding a SACCO is a platform act: tech_admin only, never a tenant tab.
  { key: 'saccos', label: 'SACCOs', icon: 'office-building-outline', route: '/admin/saccos', roles: ['tech_admin'] },
];

export function itemsForRole(role: AppRole): NavItem[] {
  return NAV_ITEMS.filter((item) => item.roles.includes(role));
}

// A phone bar fits five 64 px targets across 320 px. Roles with more destinations
// keep four of them visible and move the rest behind "More", so no destination is
// silently clipped at the edge of a scroll view.
export const MOBILE_TAB_LIMIT = 5;
export const MORE_ITEM: NavItem = {
  key: 'more',
  label: 'More',
  icon: 'dots-horizontal',
  route: '/more',
  roles: [],
};

export function mobileNavSplit(role: AppRole): {
  visible: NavItem[];
  overflow: NavItem[];
} {
  const items = itemsForRole(role);
  if (items.length <= MOBILE_TAB_LIMIT) return { visible: items, overflow: [] };
  return {
    visible: items.slice(0, MOBILE_TAB_LIMIT - 1),
    overflow: items.slice(MOBILE_TAB_LIMIT - 1),
  };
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

  const { visible, overflow } = mobileNavSplit(role);
  const moreActive = pathname === '/more' || overflow.some((item) => isActive(item.route));

  return (
    <ScrollView
      testID={testID}
      horizontal
      showsHorizontalScrollIndicator={false}
      style={[styles.tabBar, { backgroundColor: colors.card, borderTopColor: colors.outlineVariant }]}
      contentContainerStyle={styles.tabBarRow}
    >
      {visible.map((item) => (
        <NavButton
          key={item.key}
          item={item}
          active={isActive(item.route)}
          onPress={() => router.push(item.route as never)}
          rail={false}
        />
      ))}
      {overflow.length > 0 ? (
        <NavButton
          item={MORE_ITEM}
          active={moreActive}
          onPress={() => router.push('/more')}
          rail={false}
        />
      ) : null}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  tabBar: {
    borderTopWidth: 1,
    // A horizontal ScrollView is rendered as a flex child on web; without this
    // it grows to swallow the whole column and the active tab stretches to
    // full height.
    flexGrow: 0,
    flexShrink: 0,
  },
  tabBarRow: {
    flexDirection: 'row',
    flexGrow: 1,
    paddingBottom: spacing.sm,
    paddingTop: spacing.xs,
  },
  tabItem: {
    // Five tabs share the bar evenly instead of hugging the left edge.
    flexGrow: 1,
    flexBasis: 0,
    minWidth: 64,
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

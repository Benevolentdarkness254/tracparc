// Packet S08 — Notifications inbox. Contract: GET /v1/my/notifications
// (api.md §4, route #26). Read-only: alerts are generated server-side from the
// custody log, so there is no mutation path — only cursor-paginated display.
import React from 'react';
import { View, Text, Pressable, StyleSheet } from 'react-native';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { FlashList } from '@shopify/flash-list';
import { useRouter } from 'expo-router';
import {
  Screen,
  StatusChip,
  EmptyState,
  ErrorState,
  LoadingState,
  SecondaryButton,
} from '../../src/components';
import { useTheme } from '../../src/theme/ThemeProvider';
import { spacing, type } from '../../src/theme/tokens';
import { useNotifications } from '../../src/features/notifications/useNotifications';
import type { AppNotification } from '../../src/lib/api/endpoints';
import type { ParcelStatus } from '../../src/theme/tokens';

// Delivery states map to the theme's resolved sync tones (failed reuses the
// parked / needs-attention color) so dark mode keeps the same semantics.
const deliveryIcon: Record<AppNotification['delivery_status'], string> = {
  sent: 'check-circle',
  pending: 'clock-outline',
  failed: 'alert-circle-outline',
};
const deliveryTone = {
  sent: 'sent',
  pending: 'pending',
  failed: 'parked',
} as const;

function relativeTime(iso: string): string {
  const then = new Date(iso).getTime();
  if (Number.isNaN(then)) return iso;
  const seconds = Math.max(0, Math.floor((Date.now() - then) / 1000));
  if (seconds < 60) return 'just now';
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  if (days < 7) return `${days}d ago`;
  const weeks = Math.floor(days / 7);
  if (weeks < 5) return `${weeks}w ago`;
  return `${Math.floor(days / 30)}mo ago`;
}

export default function NotificationsScreen() {
  const { colors, syncColors } = useTheme();
  const router = useRouter();
  const {
    data,
    isLoading,
    isError,
    hasNextPage,
    isFetchingNextPage,
    fetchNextPage,
    refetch,
  } = useNotifications();

  const notifications = data?.pages.flatMap((page) => page) ?? [];

  const renderRow = ({ item }: { item: AppNotification }) => {
    const tone = syncColors[deliveryTone[item.delivery_status]];
    const ago = relativeTime(item.created_at);
    return (
      <Pressable
        testID={`inbox-row-${item.id}`}
        accessibilityRole="button"
        accessibilityLabel={`${item.message}. Parcel ${item.parcel_code}. ${item.delivery_status}. ${ago}.`}
        onPress={() => router.push(`/parcels/${item.parcel_code}`)}
        style={[
          styles.row,
          { backgroundColor: colors.card, borderBottomColor: colors.outlineVariant },
        ]}
      >
        <MaterialCommunityIcons
          name={deliveryIcon[item.delivery_status] as never}
          size={20}
          color={tone.fg}
          testID={`inbox-row-${item.id}-delivery`}
        />
        <View style={styles.rowBody}>
          <Text style={[type.bodyMd, { color: colors.onSurface }]} numberOfLines={2}>
            {item.message}
          </Text>
          <View style={styles.metaRow}>
            <Text style={[type.labelSm, { color: colors.onSurfaceVariant }]}>
              {item.parcel_code}
            </Text>
            <StatusChip
              status={item.parcel_status as ParcelStatus}
              testID={`inbox-row-${item.id}-status`}
            />
            <Text
              testID={`inbox-row-${item.id}-time`}
              style={[type.bodySm, styles.time, { color: colors.onSurfaceVariant }]}
            >
              {ago}
            </Text>
          </View>
        </View>
      </Pressable>
    );
  };

  return (
    <Screen title="Notifications" testID="notifications-screen" scroll={false}>
      {isLoading ? (
        <LoadingState label="Loading notifications…" testID="inbox-loading" />
      ) : isError || !data ? (
        // testID="inbox" makes ErrorState derive the required `inbox-retry` testID.
        <ErrorState
          message="Could not load notifications."
          onRetry={() => void refetch()}
          testID="inbox"
        />
      ) : notifications.length === 0 ? (
        <EmptyState
          title="No notifications yet"
          message="Parcel alerts will appear here."
          testID="inbox-empty"
        />
      ) : (
        <View style={styles.listWrap}>
          <FlashList
            data={notifications}
            renderItem={renderRow}
            keyExtractor={(item) => String(item.id)}
            style={styles.list}
            testID="inbox-list"
          />
          {hasNextPage ? (
            <SecondaryButton
              title="Load older"
              onPress={() => void fetchNextPage()}
              loading={isFetchingNextPage}
              disabled={isFetchingNextPage}
              fullWidth
              testID="inbox-load-older"
            />
          ) : null}
        </View>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  listWrap: { flex: 1, gap: spacing.sm },
  list: { flex: 1 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingVertical: spacing.md,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  rowBody: { flex: 1, gap: spacing.xs },
  metaRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  time: { marginLeft: 'auto' },
});

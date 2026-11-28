// Custody-log timeline motif: a 2px rail with a dot per event, latest highlighted.
// Read-only by design — the custody log is append-only and never edited in the UI.
// Colors come from the resolved theme via useTheme(); geometry is mode-agnostic.
import React from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { useTheme } from '../theme/ThemeProvider';
import { radius, spacing, type } from '../theme/tokens';

export interface TimelineEvent {
  id?: string;
  event_type: string;
  actor_name?: string;
  actor_role?: string;
  at?: string; // ISO timestamp
}

const EVENT_LABELS: Record<string, string> = {
  registered: 'Registered',
  price_confirmed: 'Price confirmed',
  payment_confirmed: 'Payment confirmed',
  id_issued: 'ID issued',
  dispatched: 'Dispatched',
  in_transit: 'In transit',
  arrived: 'Arrived at depot',
  released: 'Released',
};

function formatAt(at?: string): string {
  if (!at) return '';
  const d = new Date(at);
  if (Number.isNaN(d.getTime())) return at;
  return d.toLocaleString();
}

export function Timeline({
  events,
  testID,
}: {
  events: TimelineEvent[];
  testID?: string;
}) {
  const { colors } = useTheme();
  return (
    <View testID={testID} accessibilityLabel="Custody history" style={styles.container}>
      {events.map((ev, i) => {
        const latest = i === 0;
        return (
          <View key={ev.id ?? `${ev.event_type}-${i}`} style={styles.row}>
            {/* Rail + dot column */}
            <View style={styles.railCol}>
              <View
                style={[
                  styles.dot,
                  {
                    backgroundColor: latest ? colors.primary : colors.secondary,
                    borderColor: colors.surface,
                  },
                ]}
              />
              {i < events.length - 1 && (
                <View style={[styles.rail, { backgroundColor: colors.outlineVariant }]} />
              )}
            </View>
            {/* Event detail */}
            <View style={styles.body}>
              <Text
                style={[
                  type.labelMd,
                  { color: latest ? colors.onSurface : colors.onSurfaceVariant },
                ]}
              >
                {EVENT_LABELS[ev.event_type] ?? ev.event_type}
              </Text>
              {!!ev.actor_name && (
                <View style={styles.metaRow}>
                  <MaterialCommunityIcons
                    name="account-outline"
                    size={14}
                    color={colors.onSurfaceVariant}
                  />
                  <Text style={[type.bodySm, { color: colors.onSurfaceVariant }]}>
                    {ev.actor_name}
                    {ev.actor_role ? ` · ${ev.actor_role}` : ''}
                  </Text>
                </View>
              )}
              {!!ev.at && (
                <View style={styles.metaRow}>
                  <MaterialCommunityIcons
                    name="clock-outline"
                    size={14}
                    color={colors.onSurfaceVariant}
                  />
                  <Text style={[type.bodySm, { color: colors.onSurfaceVariant }]}>
                    {formatAt(ev.at)}
                  </Text>
                </View>
              )}
            </View>
          </View>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { width: '100%' },
  row: { flexDirection: 'row' },
  railCol: { width: 20, alignItems: 'center' },
  dot: {
    width: 10,
    height: 10,
    borderRadius: radius.full,
    borderWidth: 2,
    marginTop: 3,
  },
  rail: { width: 2, flex: 1, minHeight: 12 },
  body: { flex: 1, paddingLeft: spacing.sm, paddingBottom: spacing.md },
  metaRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs, marginTop: 2 },
});

// Elevated card, dense data rows and a compact data table — the high-density
// building blocks for ops screens. Flat outline depth (no shadows) per the
// Operations Enterprise system. All colors from useTheme().
import React, { type ReactNode } from 'react';
import {
  ScrollView,
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { useTheme } from '../theme/ThemeProvider';
import { radius, spacing, type } from '../theme/tokens';

export function Card({
  children,
  onPress,
  testID,
  style,
}: {
  children: ReactNode;
  onPress?: () => void;
  testID?: string;
  style?: StyleProp<ViewStyle>;
}) {
  const { colors } = useTheme();
  const cardStyle = [
    styles.card,
    { backgroundColor: colors.card, borderColor: colors.outlineVariant },
    style,
  ];
  if (onPress) {
    return (
      <TouchableOpacity
        testID={testID}
        onPress={onPress}
        activeOpacity={0.7}
        accessibilityRole="button"
        style={cardStyle}
      >
        {children}
      </TouchableOpacity>
    );
  }
  return (
    <View testID={testID} style={cardStyle}>
      {children}
    </View>
  );
}

export function DataRow({
  label,
  value,
  icon,
  onPress,
  testID,
  muted,
}: {
  label: string;
  value?: ReactNode;
  icon?: string;
  onPress?: () => void;
  testID?: string;
  muted?: boolean;
}) {
  const { colors } = useTheme();
  const content = (
    <>
      {icon ? (
        <MaterialCommunityIcons
          name={icon as never}
          size={20}
          color={colors.onSurfaceVariant}
          style={styles.rowIcon}
        />
      ) : null}
      <Text style={[type.bodyMd, { color: muted ? colors.onSurfaceVariant : colors.onSurface }]}>
        {label}
      </Text>
      {value !== undefined && (
        <View style={styles.value}>
          {typeof value === 'string' ? (
            <Text style={[type.labelMd, { color: colors.onSurface }]}>{value}</Text>
          ) : (
            value
          )}
        </View>
      )}
      {onPress ? (
        <MaterialCommunityIcons name="chevron-right" size={20} color={colors.onSurfaceVariant} />
      ) : null}
    </>
  );
  const rowStyle = [styles.row, { borderBottomColor: colors.outlineVariant }];
  if (onPress) {
    return (
      <TouchableOpacity
        testID={testID}
        onPress={onPress}
        activeOpacity={0.7}
        accessibilityRole="button"
        accessibilityLabel={label}
        style={rowStyle}
      >
        {content}
      </TouchableOpacity>
    );
  }
  return (
    <View testID={testID} style={rowStyle}>
      {content}
    </View>
  );
}

export interface Column<T> {
  key: string;
  header: string;
  render: (row: T) => ReactNode;
  width?: number;
}

// Small in-memory table; suitable for admin lists (tiers, rate config). Large
// operational lists should use FlashList directly rather than this component.
export function DataTable<T>({
  columns,
  data,
  rowKey,
  testID,
}: {
  columns: Column<T>[];
  data: T[];
  rowKey: (row: T) => string;
  testID?: string;
}) {
  const { colors } = useTheme();
  return (
    // Horizontal scroll keeps wide admin tables usable on phones instead of
    // squashing/overlapping fixed-width columns.
    <ScrollView horizontal contentContainerStyle={styles.tableScroll}>
      <View
        testID={testID}
        style={[styles.table, { borderColor: colors.outlineVariant, backgroundColor: colors.card }]}
      >
        <View style={[styles.tableHeader, { backgroundColor: colors.surfaceContainer }]}>
          {columns.map((col) => (
            <Text
              key={col.key}
              style={[type.labelSm, { color: colors.onSurfaceVariant, width: col.width ?? 'auto' }]}
            >
              {col.header.toUpperCase()}
            </Text>
          ))}
        </View>
        {data.map((row, i) => (
          <View
            key={rowKey(row)}
            testID={testID ? `${testID}-row-${i}` : undefined}
            style={[
              styles.tableRow,
              {
                backgroundColor: i % 2 === 1 ? colors.surfaceContainerLow : 'transparent',
                borderTopColor: colors.outlineVariant,
              },
            ]}
          >
            {columns.map((col) => (
              <View key={col.key} style={[styles.cell, { width: col.width ?? 'auto' }]}>
                {col.render(row)}
              </View>
            ))}
          </View>
        ))}
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  card: {
    borderWidth: 1,
    borderRadius: radius.base,
    padding: spacing.lg,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 48,
    borderBottomWidth: StyleSheet.hairlineWidth,
    gap: spacing.sm,
  },
  rowIcon: { marginRight: 2 },
  value: { marginLeft: 'auto', flexShrink: 1 },
  table: { borderWidth: 1, borderRadius: radius.base, overflow: 'hidden' },
  tableScroll: { minWidth: '100%' },
  tableHeader: { flexDirection: 'row', padding: spacing.sm, gap: spacing.md },
  tableRow: { flexDirection: 'row', padding: spacing.sm, gap: spacing.md, borderTopWidth: StyleSheet.hairlineWidth },
  cell: { flexShrink: 1 },
});

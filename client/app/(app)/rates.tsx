// Staff price table (ops managers / tech admins). Config rows are retired, never
// hard-deleted (ANCHOR D2/D8) — custody history references them — and a retire
// covers all three size cells so the D1 completeness grid is never left broken.
import React, { useState } from 'react';
import { View, Text, TextInput, ScrollView, StyleSheet } from 'react-native';
import { FlashList } from '@shopify/flash-list';
import { useQueryClient } from '@tanstack/react-query';
import {
  Screen,
  EmptyState,
  ErrorState,
  LoadingState,
  PrimaryButton,
  SecondaryButton,
  Snackbar,
} from '../../src/components';
import { useTheme } from '../../src/theme/ThemeProvider';
import { radius, spacing, type } from '../../src/theme/tokens';
import { useRates } from '../../src/features/rates/useRates';
import { useAuthStore } from '../../src/lib/auth/authStore';
import { endpoints, type Rate } from '../../src/lib/api/endpoints';
import { apiErrorMessage } from '../../src/lib/api/client';

const EDIT_ROLES = ['parcel_ops_manager', 'tech_admin'];
const SIZES = ['small', 'medium', 'large'] as const;
type Size = (typeof SIZES)[number];

// A destination is one editable unit: all three size cells together (D1).
type DraftGroup = {
  id: string;
  destination: string;
  fees: Record<Size, string>;
  isNew: boolean;
};

function groupsFromRates(rows: Rate[]): DraftGroup[] {
  const byDestination = new Map<string, Rate[]>();
  rows.forEach((row) => {
    const list = byDestination.get(row.destination) ?? [];
    list.push(row);
    byDestination.set(row.destination, list);
  });
  return Array.from(byDestination.entries()).map(([destination, list], index) => ({
    id: `g${index}`,
    destination,
    fees: {
      small: String(list.find((r) => r.size_class === 'small')?.fee ?? ''),
      medium: String(list.find((r) => r.size_class === 'medium')?.fee ?? ''),
      large: String(list.find((r) => r.size_class === 'large')?.fee ?? ''),
    },
    isNew: false,
  }));
}

function rowsFromGroups(groups: DraftGroup[]) {
  return groups.flatMap((group) =>
    SIZES.map((size) => ({
      destination: group.destination.trim(),
      size_class: size,
      fee: group.fees[size].trim(),
    })),
  );
}

// View mode groups rates by destination: one row per destination, with a
// size column per cell (S/M/L) instead of one tall row per rate.
type ViewRow = {
  key: string;
  destination: string;
  cells: { size: Size; fee: string }[];
};

function viewRowsFromRates(rows: Rate[]): ViewRow[] {
  const byDestination = new Map<string, { size: Size; fee: string }[]>();
  rows.forEach((row) => {
    const list = byDestination.get(row.destination) ?? [];
    list.push({ size: row.size_class as Size, fee: String(row.fee) });
    byDestination.set(row.destination, list);
  });
  return Array.from(byDestination.entries()).map(([destination, cells]) => ({
    key: destination,
    destination,
    cells,
  }));
}

export default function RatesScreen() {
  const { colors } = useTheme();
  const queryClient = useQueryClient();
  const role = useAuthStore((s) => s.identity?.role);
  const canEdit = !!role && EDIT_ROLES.includes(role);
  const { data, isLoading, isError, refetch } = useRates();
  const [editing, setEditing] = useState(false);
  const [groups, setGroups] = useState<DraftGroup[]>([]);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  function startEditing() {
    setGroups(groupsFromRates(data ?? []));
    setNotice(null);
    setEditing(true);
  }

  function changeGroup(index: number, patch: Partial<DraftGroup>) {
    setGroups((prev) => prev.map((group, i) => (i === index ? { ...group, ...patch } : group)));
  }

  function changeFee(index: number, size: Size, fee: string) {
    setGroups((prev) =>
      prev.map((group, i) =>
        i === index ? { ...group, fees: { ...group.fees, [size]: fee } } : group,
      ),
    );
  }

  function addDestination() {
    setGroups((prev) => [
      ...prev,
      {
        id: `new-${Date.now()}-${prev.length}`,
        destination: '',
        fees: { small: '', medium: '', large: '' },
        isNew: true,
      },
    ]);
  }

  async function refresh() {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ['rates'] }),
      queryClient.invalidateQueries({ queryKey: ['config-state'] }),
    ]);
  }

  async function onSave() {
    const invalid = groups.some(
      (group) =>
        !group.destination.trim() ||
        SIZES.some(
          (size) =>
            !/^\d+(\.\d+)?$/.test(group.fees[size].trim()) || Number(group.fees[size]) <= 0,
        ),
    );
    if (invalid) {
      setNotice('Every destination needs a name and a valid KES fee for small, medium and large.');
      return;
    }
    setSaving(true);
    setNotice(null);
    try {
      await endpoints.putConfig('rates', rowsFromGroups(groups));
      await refresh();
      setEditing(false);
    } catch (error) {
      setNotice(apiErrorMessage(error));
    } finally {
      setSaving(false);
    }
  }

  async function onRetire(index: number) {
    const group = groups[index];
    if (!group) return;
    if (!group.isNew) {
      setSaving(true);
      setNotice(null);
      try {
        const result = await endpoints.retireConfig(
          'rates',
          SIZES.map((size) => ({
            destination: group.destination,
            size_class: size,
            fee: group.fees[size] || '0',
          })),
        );
        if (result.retired === 0) {
          setNotice('No active rate rows matched — reload and try again.');
          setSaving(false);
          return;
        }
        await refresh();
      } catch (error) {
        setNotice(apiErrorMessage(error));
        setSaving(false);
        return;
      }
      setSaving(false);
    }
    setGroups((prev) => prev.filter((_, i) => i !== index));
    setNotice('Destination retired — it will no longer be offered for dispatch.');
  }

  const rows = viewRowsFromRates(data ?? []);
  const renderRow = ({ item, index }: { item: ViewRow; index: number }) => (
    <View
      testID={`rate-row-${index}`}
      accessibilityLabel={`${item.destination}: ${item.cells.map((c) => `${c.size} ${c.fee}`).join(', ')}`}
      style={[styles.row, { backgroundColor: colors.card, borderBottomColor: colors.outlineVariant }]}
    >
      <Text style={[type.labelMd, { color: colors.onSurface }]}>{item.destination}</Text>
      {item.cells.map((cell) => (
        <View
          key={cell.size}
          accessibilityLabel={`Size: ${cell.size}`}
          style={[styles.chip, { backgroundColor: colors.secondaryContainer }]}
        >
          <Text style={[type.labelSm, { color: colors.onSecondaryContainer }]}>{cell.size}</Text>
          <Text style={[type.labelMd, { color: colors.onSurface }]}>{`KES ${cell.fee}`}</Text>
        </View>
      ))}
    </View>
  );

  return (
    <Screen
      title="Rates"
      testID="rates-screen"
      scroll={false}
      footer={
        editing ? (
          <View style={styles.footerActions}>
            <SecondaryButton
              title="Cancel"
              onPress={() => setEditing(false)}
              testID="rates-cancel"
            />
            <PrimaryButton
              title={saving ? 'Saving…' : 'Save rates'}
              onPress={() => void onSave()}
              disabled={saving || groups.length === 0}
              testID="rates-save"
            />
          </View>
        ) : undefined
      }
    >
      {!editing && canEdit && !!data?.length ? (
        <View style={styles.editAction}>
          <SecondaryButton title="Edit rates" onPress={startEditing} testID="rates-edit" />
        </View>
      ) : null}
      {!editing && isLoading ? (
        <LoadingState label="Loading rates…" testID="rates-loading" />
      ) : !editing && (isError || !data) ? (
        <ErrorState
          message="Could not load rates."
          onRetry={() => void refetch()}
          testID="rates"
        />
      ) : !editing && (!data || data.length === 0) ? (
        <EmptyState
          title="No rates yet"
          message="Price rows will appear here."
          testID="rates-empty"
        />
      ) : editing ? (
        <ScrollView style={styles.list} keyboardShouldPersistTaps="handled">
          {groups.map((group, groupIndex) => (
            <View
              key={group.id}
              testID={`rate-group-${groupIndex}`}
              style={[
                styles.group,
                { backgroundColor: colors.card, borderColor: colors.outlineVariant },
              ]}
            >
              <TextInput
                testID={`rate-destination-${groupIndex}`}
                accessibilityLabel={`Destination ${groupIndex + 1}`}
                placeholder="Destination"
                value={group.destination}
                onChangeText={(value) => changeGroup(groupIndex, { destination: value })}
                style={[
                  type.labelMd,
                  styles.destinationInput,
                  { color: colors.onSurface, borderColor: colors.outline },
                ]}
              />
              <View style={styles.sizeGrid}>
                {SIZES.map((size, sizeIndex) => (
                  <View key={size} style={styles.sizeCell}>
                    <Text style={[type.labelSm, { color: colors.onSurfaceVariant }]}>{size}</Text>
                    <TextInput
                      testID={`rate-fee-${groupIndex * SIZES.length + sizeIndex}`}
                      accessibilityLabel={`Fee for ${group.destination || 'new destination'}, ${size} in KES`}
                      keyboardType="decimal-pad"
                      placeholder="KES"
                      value={group.fees[size]}
                      onChangeText={(value) => changeFee(groupIndex, size, value)}
                      style={[
                        type.labelMd,
                        styles.input,
                        { color: colors.onSurface, borderColor: colors.outline },
                      ]}
                    />
                  </View>
                ))}
              </View>
              <SecondaryButton
                title={group.isNew ? 'Remove' : 'Retire destination'}
                onPress={() => void onRetire(groupIndex)}
                testID={`rate-retire-${groupIndex}`}
              />
            </View>
          ))}
          <SecondaryButton
            title="Add destination"
            onPress={addDestination}
            testID="rates-add-destination"
          />
        </ScrollView>
      ) : (
        <FlashList<ViewRow>
          data={rows}
          renderItem={renderRow}
          keyExtractor={(item) => item.key}
          style={styles.list}
          testID="rates-list"
        />
      )}
      <Snackbar
        message={notice ?? ''}
        visible={!!notice}
        onDismiss={() => setNotice(null)}
        testID="rates-snackbar"
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  list: { flex: 1 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingVertical: spacing.md,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  chip: {
    borderRadius: radius.full,
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.xs,
  },
  fee: { marginLeft: 'auto' },
  group: {
    gap: spacing.sm,
    padding: spacing.md,
    borderRadius: radius.base,
    borderWidth: 1,
    marginBottom: spacing.md,
  },
  destinationInput: {
    borderBottomWidth: 1,
    paddingVertical: spacing.xs,
  },
  sizeGrid: { flexDirection: 'row', gap: spacing.sm },
  sizeCell: { flex: 1, gap: spacing.xs },
  input: {
    borderBottomWidth: 1,
    paddingVertical: spacing.xs,
    paddingHorizontal: spacing.sm,
  },
  editAction: { alignItems: 'flex-start', marginBottom: spacing.sm },
  footerActions: { flexDirection: 'row', gap: spacing.sm },
});

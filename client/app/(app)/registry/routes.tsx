// Manual route editor for ops managers / tech admins (ANCHOR D1/D8). Full CRUD:
// create a route, read the active mirror, update stages, and RETIRE a route.
// "Delete" is a retire (retired_at = now()), never a hard DELETE (D2), because
// custody events reference config rows and would otherwise lose their history.
// Stages are stored canonically as a JSON array string by the server.
import React, { useEffect, useState } from 'react';
import { View, Text, TextInput, StyleSheet } from 'react-native';
import { useQueryClient } from '@tanstack/react-query';
import {
  Screen,
  Card,
  EmptyState,
  ErrorState,
  LoadingState,
  PrimaryButton,
  SecondaryButton,
  Snackbar,
} from '../../../src/components';
import { useTheme } from '../../../src/theme/ThemeProvider';
import { radius, spacing, type } from '../../../src/theme/tokens';
import { useAuthStore } from '../../../src/lib/auth/authStore';
import { endpoints, type RegistryRow } from '../../../src/lib/api/endpoints';
import { apiErrorMessage } from '../../../src/lib/api/client';
import { useRegistryDomain } from '../../../src/features/registry/useRegistry';

const ADMIN_ROLES = ['tech_admin', 'parcel_ops_manager'];

type RouteDraft = { row: RegistryRow; isNew: boolean };

function parseStages(input: string): string[] {
  const trimmed = input.trim();
  if (!trimmed) return [];
  // Accept a pasted JSON array or a plain "Nairobi, Nakuru, Kisumu" list.
  if (trimmed.startsWith('[')) {
    try {
      const parsed: unknown = JSON.parse(trimmed);
      if (Array.isArray(parsed)) return parsed.map(String).map((s) => s.trim()).filter(Boolean);
    } catch {
      // Fall through and treat it as plain text.
    }
  }
  return trimmed.split(',').map((s) => s.trim()).filter(Boolean);
}

export default function RegistryRoutesScreen() {
  const { colors } = useTheme();
  const queryClient = useQueryClient();
  const role = useAuthStore((s) => s.identity?.role);
  const allowed = !!role && ADMIN_ROLES.includes(role);
  const { data, isLoading, isError, refetch } = useRegistryDomain('routes', allowed);
  const [draft, setDraft] = useState<RouteDraft[]>([]);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  // Re-seed the draft whenever the server rows change (initial load, refetch,
  // or a successful save) so edits never linger against stale data.
  useEffect(() => {
    setDraft((data ?? []).map((row) => ({ row: { ...row }, isNew: false })));
  }, [data]);

  function changeField(index: number, field: 'origin' | 'destination' | 'stages', value: string) {
    setDraft((prev) =>
      prev.map((entry, i) =>
        i === index ? { ...entry, row: { ...entry.row, [field]: value } } : entry,
      ),
    );
  }

  function addRoute() {
    setDraft((prev) => [
      ...prev,
      { row: { origin: '', destination: '', stages: '' }, isNew: true },
    ]);
  }

  async function refresh() {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ['registry', 'routes'] }),
      queryClient.invalidateQueries({ queryKey: ['config-state'] }),
      queryClient.invalidateQueries({ queryKey: ['routes'] }),
    ]);
  }

  async function onSave() {
    const invalid = draft.some(({ row }) => {
      const stages = parseStages(row.stages ?? '');
      return (
        !row.origin?.trim() ||
        !row.destination?.trim() ||
        row.origin.trim() === row.destination.trim() ||
        stages.length < 2
      );
    });
    if (invalid) {
      setNotice('Every route needs distinct origin/destination and at least two stages.');
      return;
    }
    setSaving(true);
    setNotice(null);
    try {
      await endpoints.putConfig(
        'routes',
        draft.map(({ row }) => ({
          ...row,
          stages: JSON.stringify(parseStages(row.stages ?? '')),
        })),
      );
      await refresh();
      setNotice('Routes saved.');
    } catch (error) {
      setNotice(apiErrorMessage(error));
    } finally {
      setSaving(false);
    }
  }

  async function onRetire(index: number) {
    const entry = draft[index];
    if (!entry) return;
    // A just-added route exists only in the draft: nothing to retire server-side.
    if (!entry.isNew) {
      setSaving(true);
      setNotice(null);
      try {
        const result = await endpoints.retireConfig('routes', [entry.row]);
        if (result.retired === 0) {
          setNotice('No active route matched — reload and try again.');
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
    setDraft((prev) => prev.filter((_, i) => i !== index));
    setNotice('Route retired — it will no longer be offered for dispatch.');
  }

  if (!allowed) {
    return (
      <Screen title="Edit routes" testID="routes-screen">
        <EmptyState
          icon="lock-outline"
          title="Registry administration"
          message="Route editing is available to ops managers and tech admins"
          testID="routes-forbidden"
        />
      </Screen>
    );
  }

  return (
    <Screen
      title="Edit routes"
      testID="routes-screen"
      footer={
        <View style={styles.footer}>
          <SecondaryButton title="Add route" onPress={addRoute} testID="routes-add" />
          <PrimaryButton
            title={saving ? 'Saving…' : 'Save routes'}
            onPress={() => void onSave()}
            disabled={saving || draft.length === 0}
            testID="routes-save"
          />
        </View>
      }
    >
      {isLoading ? (
        <LoadingState label="Loading routes…" testID="routes-loading" />
      ) : isError || !data ? (
        <ErrorState message="Could not load routes." onRetry={() => void refetch()} testID="routes" />
      ) : data.length === 0 && draft.length === 0 ? (
        <EmptyState
          icon="routes"
          title="No routes yet"
          message="Add a route below, or import routes from the registry first."
          testID="routes-empty"
        />
      ) : (
        <View style={styles.list}>
          {draft.map(({ row, isNew }, index) => (
            <Card key={`${row.origin}-${row.destination}-${index}`} testID={`route-row-${index}`} style={styles.row}>
              <TextInput
                testID={`route-origin-${index}`}
                accessibilityLabel={`Origin for route ${index + 1}`}
                placeholder="Origin"
                value={row.origin ?? ''}
                onChangeText={(value) => changeField(index, 'origin', value)}
                style={[
                  type.labelMd,
                  styles.input,
                  { color: colors.onSurface, borderColor: colors.outlineVariant },
                ]}
              />
              <TextInput
                testID={`route-destination-${index}`}
                accessibilityLabel={`Destination for route ${index + 1}`}
                placeholder="Destination"
                value={row.destination ?? ''}
                onChangeText={(value) => changeField(index, 'destination', value)}
                style={[
                  type.labelMd,
                  styles.input,
                  { color: colors.onSurface, borderColor: colors.outlineVariant },
                ]}
              />
              <Text style={[type.bodySm, { color: colors.onSurfaceVariant, marginTop: spacing.xs }]}>
                Stages (comma separated)
              </Text>
              <TextInput
                testID={`route-stages-${index}`}
                accessibilityLabel={`Stages for ${row.origin} to ${row.destination}`}
                value={row.stages ?? ''}
                onChangeText={(value) => changeField(index, 'stages', value)}
                multiline
                style={[
                  type.bodyMd,
                  styles.input,
                  {
                    color: colors.onSurface,
                    backgroundColor: colors.surfaceContainerLow,
                    borderColor: colors.outlineVariant,
                  },
                ]}
              />
              <SecondaryButton
                title={isNew ? 'Remove' : 'Retire route'}
                onPress={() => void onRetire(index)}
                testID={`route-retire-${index}`}
              />
            </Card>
          ))}
        </View>
      )}
      <Snackbar
        message={notice ?? ''}
        visible={!!notice}
        onDismiss={() => setNotice(null)}
        testID="routes-snackbar"
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  list: { gap: spacing.md },
  row: { gap: spacing.xs },
  input: {
    minHeight: 44,
    padding: spacing.sm,
    borderWidth: 1,
    borderRadius: radius.base,
  },
  footer: { flexDirection: 'row', gap: spacing.sm },
});

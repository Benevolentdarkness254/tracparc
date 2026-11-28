// Packet S11 — tier ladder config (ops only). The PUT is a WHOLE-LADDER
// replacement: the server rejects partial/duplicate tiers with 400, so we send
// all three rows (standard/silver/gold) exactly as loaded — never a diff.
import React, { useEffect, useRef, useState } from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { FlashList } from '@shopify/flash-list';
import { useRouter } from 'expo-router';
import {
  Screen,
  Card,
  DataRow,
  FormField,
  PrimaryButton,
  EmptyState,
  ErrorState,
  LoadingState,
  Snackbar,
} from '../../../src/components';
import { useTheme } from '../../../src/theme/ThemeProvider';
import { spacing, type } from '../../../src/theme/tokens';
import { useAuthStore } from '../../../src/lib/auth/authStore';
import { endpoints, type CrmTier } from '../../../src/lib/api/endpoints';
import { apiErrorMessage } from '../../../src/lib/api/client';
import { CRM_OPS_ROLE, useCrmTiers } from '../../../src/features/crm/useCrm';

type DraftTier = { tier: string; min_parcels: string; discount_pct: string };

function toDraft(tiers: CrmTier[]): DraftTier[] {
  return tiers.map((t) => ({
    tier: t.tier,
    min_parcels: String(t.min_parcels),
    discount_pct: String(t.discount_pct),
  }));
}

export default function CrmTiersScreen() {
  const router = useRouter();
  const { colors } = useTheme();
  const role = useAuthStore((s) => s.identity?.role);
  const isOps = role === CRM_OPS_ROLE;
  const { data, isLoading, isError, refetch } = useCrmTiers(isOps);
  const [draft, setDraft] = useState<DraftTier[]>([]);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const seeded = useRef(false);

  // Seed editable fields ONCE. A ref guard (not [data] alone) is required:
  // TanStack Query replaces `data` identity on refetch/focus, and without the
  // guard that would overwrite the operator's in-progress tier edits.
  useEffect(() => {
    if (data && !seeded.current) {
      setDraft(toDraft(data.tiers));
      seeded.current = true;
    }
  }, [data]);

  if (!isOps) {
    return (
      <Screen title="Tier configuration" onBack={() => router.back()} testID="crm-tiers-screen">
        <EmptyState
          icon="lock-outline"
          title="Ops managers only"
          message="Tier configuration is available to ops managers."
          testID="crm-forbidden"
        />
      </Screen>
    );
  }

  function update(index: number, field: 'min_parcels' | 'discount_pct', value: string) {
    setDraft((prev) => prev.map((t, i) => (i === index ? { ...t, [field]: value } : t)));
  }

  async function save() {
    const tiers: CrmTier[] = draft.map((t) => ({
      tier: t.tier,
      min_parcels: Number(t.min_parcels),
      discount_pct: Number(t.discount_pct),
    }));
    const invalid =
      tiers.length !== 3 ||
      draft.some((t) => t.min_parcels.trim() === '' || t.discount_pct.trim() === '') ||
      tiers.some(
        (t) =>
          !Number.isInteger(t.min_parcels) ||
          t.min_parcels < 0 ||
          !Number.isFinite(t.discount_pct) ||
          t.discount_pct < 0 ||
          t.discount_pct > 100,
      );
    if (invalid) {
      setMessage('Enter all 3 tiers with valid numbers.');
      return;
    }
    setSaving(true);
    setMessage(null);
    try {
      const saved = await endpoints.putCrmTiers(tiers);
      setDraft(toDraft(saved.tiers));
      setMessage('Tier configuration saved.');
    } catch (e) {
      // Server error contract is {"error": "..."}; surface it verbatim.
      setMessage(apiErrorMessage(e));
    } finally {
      setSaving(false);
    }
  }

  const renderRow = ({ item, index }: { item: DraftTier; index: number }) => (
    <View
      testID={`crm-tier-row-${index}`}
      accessibilityLabel={`${item.tier} tier configuration`}
      style={[
        styles.row,
        { backgroundColor: colors.card, borderBottomColor: colors.outlineVariant },
      ]}
    >
      <Text style={[type.headlineSm, { color: colors.onSurface }]}>{item.tier}</Text>
      <FormField
        label="Min parcels"
        value={item.min_parcels}
        onChangeText={(v) => update(index, 'min_parcels', v)}
        keyboardType="number-pad"
        testID={`crm-tier-min-${index}`}
      />
      <FormField
        label="Discount %"
        value={item.discount_pct}
        onChangeText={(v) => update(index, 'discount_pct', v)}
        keyboardType="decimal-pad"
        testID={`crm-tier-discount-${index}`}
      />
    </View>
  );

  return (
    <Screen
      title="Tier configuration"
      onBack={() => router.back()}
      testID="crm-tiers-screen"
      scroll={false}
    >
      {isLoading ? (
        <LoadingState label="Loading tiers…" testID="crm-tiers-loading" />
      ) : isError || !data ? (
        // testID="crm-tiers" makes ErrorState derive `crm-tiers-retry`.
        <ErrorState
          message="Could not load tiers."
          onRetry={() => void refetch()}
          testID="crm-tiers"
        />
      ) : (
        <View style={styles.content}>
          <Card testID="crm-tier-meta">
            <DataRow
              label="Window (days)"
              value={String(data.window_days)}
              testID="crm-tier-window"
            />
            <DataRow
              label="Points per delivery"
              value={String(data.points_per_delivery)}
              testID="crm-tier-points"
            />
          </Card>
          <FlashList
            data={draft}
            renderItem={renderRow}
            keyExtractor={(item) => item.tier}
            style={styles.list}
            testID="crm-tiers-list"
          />
          <PrimaryButton
            title="Save tiers"
            onPress={() => void save()}
            loading={saving}
            disabled={draft.length !== 3 || saving}
            fullWidth
            testID="crm-tier-save"
          />
        </View>
      )}
      <Snackbar
        message={message ?? ''}
        visible={!!message}
        onDismiss={() => setMessage(null)}
        testID="crm-tiers-snackbar"
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  content: { flex: 1, gap: spacing.md },
  list: { flex: 1 },
  row: {
    paddingVertical: spacing.md,
    borderBottomWidth: StyleSheet.hairlineWidth,
    gap: spacing.xs,
  },
});

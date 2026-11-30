// Packet S14 — import reference data from the API or a file manifest. The write
// is an explicit admin action (POST /v1/admin/import/:domain) via a React Query
// mutation; it is NOT a custody event and does not touch the outbox. Read-only
// guarantee: conflicts are surfaced for human resolution in the SOURCE system
// — this screen never auto-merges or deletes anything.
import React, { useState } from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { useRouter } from 'expo-router';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import {
  Screen,
  Card,
  SelectField,
  PrimaryButton,
  SecondaryButton,
  Snackbar,
} from '../../../src/components';
import { useTheme } from '../../../src/theme/ThemeProvider';
import { radius, spacing, type } from '../../../src/theme/tokens';
import { endpoints, type ImportOutcome } from '../../../src/lib/api/endpoints';
import { apiErrorMessage } from '../../../src/lib/api/client';
import { describeRow } from '../../../src/features/registry/describeRow';

type Tone = 'neutral' | 'danger' | 'success';
type ImportVars = { domain: string; source: 'api' | 'file'; dryRun: boolean };

const DOMAIN_OPTIONS = ['depots', 'routes', 'vehicles', 'crew', 'staff', 'rates'].map((v) => ({
  label: v,
  value: v,
}));
const SOURCE_OPTIONS = [
  { label: 'api', value: 'api' },
  { label: 'file', value: 'file' },
];
const COUNT_KEYS = ['new', 'updated', 'conflict', 'unchanged'] as const;

function ToneChip({
  label,
  tone,
  testID,
}: {
  label: string;
  tone: Tone;
  testID?: string;
}) {
  const { colors } = useTheme();
  const palette =
    tone === 'danger'
      ? { bg: colors.errorContainer, fg: colors.onErrorContainer }
      : tone === 'success'
        ? { bg: colors.secondaryContainer, fg: colors.onSecondaryContainer }
        : { bg: colors.surfaceContainer, fg: colors.onSurfaceVariant };
  return (
    <View
      testID={testID}
      accessibilityLabel={label}
      style={[styles.chip, { backgroundColor: palette.bg }]}
    >
      <Text style={[type.labelSm, { color: palette.fg }]}>{label}</Text>
    </View>
  );
}

export default function RegistryImportScreen() {
  const router = useRouter();
  const { colors } = useTheme();
  const queryClient = useQueryClient();
  const [domain, setDomain] = useState<string | null>('depots');
  const [source, setSource] = useState<'api' | 'file' | null>('api');
  const [dryRun, setDryRun] = useState(true);
  const [result, setResult] = useState<ImportOutcome | null>(null);
  const [error, setError] = useState<string | null>(null);

  const mutation = useMutation({
    mutationFn: (vars: ImportVars) => endpoints.postImport(vars.domain, vars.source, vars.dryRun),
    onMutate: () => {
      setError(null);
      setResult(null);
    },
    onSuccess: (data) => {
      setResult(data);
      // Refresh derived surfaces after a successful apply (or a dry-run peek).
      void queryClient.invalidateQueries({ queryKey: ['config-state'] });
      void queryClient.invalidateQueries({ queryKey: ['import-reports'] });
      void queryClient.invalidateQueries({ queryKey: ['config-conflicts'] });
    },
    onError: (e) => {
      // Server error contract is {"error": "..."}; surface it verbatim.
      setError(apiErrorMessage(e));
    },
  });

  const counts = result
    ? {
        new: result.counts?.new ?? result.result.new.length,
        updated: result.counts?.updated ?? result.result.updated.length,
        conflict: result.counts?.conflict ?? result.result.conflict.length,
        unchanged: result.counts?.unchanged ?? result.result.unchanged,
      }
    : null;

  return (
    <Screen title="Import reference data" onBack={() => router.back()} testID="import-screen">
      <Card style={styles.form}>
        <SelectField
          label="Domain"
          value={domain}
          options={DOMAIN_OPTIONS}
          onSelect={setDomain}
          placeholder="Select a domain"
          testID="import-domain"
        />
        <SelectField
          label="Source"
          value={source}
          options={SOURCE_OPTIONS}
          onSelect={(v) => setSource(v as 'api' | 'file')}
          placeholder="Select a source"
          testID="import-source"
        />
        <SecondaryButton
          title={`Dry run: ${dryRun ? 'On' : 'Off'}`}
          onPress={() => setDryRun((v) => !v)}
          testID="import-dry-toggle"
        />
        <PrimaryButton
          title="Run import"
          onPress={() => {
            if (!domain || !source) return;
            mutation.mutate({ domain, source, dryRun });
          }}
          loading={mutation.isPending}
          disabled={!domain || !source || mutation.isPending}
          fullWidth
          testID="import-run"
        />
      </Card>

      {result && counts ? (
        <Card testID="import-result" style={styles.result}>
          <Text style={[type.headlineSm, { color: colors.onSurface }]}>Import result</Text>
          <View style={styles.badges}>
            <ToneChip label={`Source: ${result.source}`} tone="neutral" testID="import-source-badge" />
            <ToneChip
              label={result.outcome}
              tone={
                result.outcome === 'conflict' || result.outcome === 'failed' ? 'danger' : 'success'
              }
              testID="import-outcome"
            />
          </View>
          <View style={styles.counts}>
            {COUNT_KEYS.map((key) => (
              <View
                key={key}
                testID={`import-count-${key}`}
                accessibilityLabel={`${key}: ${counts[key]}`}
                style={styles.count}
              >
                <Text style={[type.labelSm, { color: colors.onSurfaceVariant }]}>{key}</Text>
                <Text style={[type.labelMd, { color: colors.onSurface }]}>{String(counts[key])}</Text>
              </View>
            ))}
          </View>
          <Text
            testID="import-digest"
            accessibilityLabel={`Digest: ${result.digest}`}
            style={[type.bodySm, { color: colors.onSurfaceVariant }]}
          >
            {`Digest: ${result.digest}`}
          </Text>

          {result.outcome === 'conflict' ? (
            <View style={styles.conflicts}>
              <Text
                testID="import-conflict-note"
                accessibilityLabel="Conflicts are never auto-merged — resolve in the source system"
                style={[type.bodySm, { color: colors.onErrorContainer }]}
              >
                Conflicts are never auto-merged — resolve in the source system
              </Text>
              {(result.conflicts ?? []).map((c, i) => (
                <View
                  key={`${c.key}-${i}`}
                  testID={`import-conflict-${i}`}
                  accessibilityLabel={`Conflict: ${c.key}`}
                  style={[styles.conflictRow, { borderBottomColor: colors.outlineVariant }]}
                >
                  <Text style={[type.labelSm, { color: colors.onSurface }]}>{c.key}</Text>
                  <Text style={[type.bodySm, { color: colors.onSurfaceVariant }]}>{`Existing: ${describeRow(c.existing)}`}</Text>
                  <Text style={[type.bodySm, { color: colors.onSurfaceVariant }]}>{`Incoming: ${describeRow(c.incoming)}`}</Text>
                  <Text style={[type.bodySm, { color: colors.onSurfaceVariant }]}>{c.reason}</Text>
                </View>
              ))}
            </View>
          ) : null}
        </Card>
      ) : null}

      <Snackbar
        message={error ?? ''}
        visible={!!error}
        onDismiss={() => setError(null)}
        testID="import-error"
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  form: { gap: spacing.sm, marginBottom: spacing.md },
  result: { gap: spacing.sm },
  badges: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  counts: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.md },
  count: { gap: spacing.xs },
  conflicts: { gap: spacing.sm },
  conflictRow: { gap: spacing.xs, paddingVertical: spacing.sm, borderBottomWidth: StyleSheet.hairlineWidth },
  chip: {
    borderRadius: radius.full,
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.xs,
  },
});

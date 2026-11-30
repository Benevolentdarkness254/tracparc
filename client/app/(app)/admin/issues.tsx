// The technical issue queue — what the users of this SACCO reported as broken.
//
// An issue report is NOT a custody record: it never enters the parcel event
// log, so nothing here can move a parcel. The queue is read-only (there is no
// update and no delete) and the server owns it — it answers 403 for anyone
// but a tech admin or the parcel ops manager. The client gate below mirrors
// that rule so a customer never triggers a request that is bound to fail.
import React, { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import {
  Screen,
  EmptyState,
  ErrorState,
  LoadingState,
  SecondaryButton,
} from '../../../src/components';
import { useTheme } from '../../../src/theme/ThemeProvider';
import { radius, spacing, type } from '../../../src/theme/tokens';
import { useAuthStore } from '../../../src/lib/auth/authStore';
import { type IssueReportRow } from '../../../src/lib/api/endpoints';
import { relativeAge, useIssueReports } from '../../../src/features/admin/useIssueReports';

const ADMIN_ROLES = ['tech_admin', 'parcel_ops_manager'];

type Category = IssueReportRow['category'];

const FILTERS: { key: Category | ''; label: string }[] = [
  { key: '', label: 'All' },
  { key: 'bug', label: 'Bug' },
  { key: 'network', label: 'Network' },
  { key: 'data', label: 'Data' },
  { key: 'other', label: 'Other' },
];

const CATEGORY_LABELS: Record<Category, string> = {
  bug: 'Bug',
  network: 'Network',
  data: 'Data',
  other: 'Other',
};

// The category is the triage key the technical team sorts by, so it is a
// semantic pill rather than plain text.
function CategoryChip({ category, testID }: { category: Category; testID?: string }) {
  const { colors } = useTheme();
  const palette =
    category === 'bug'
      ? { bg: colors.errorContainer, fg: colors.onErrorContainer }
      : category === 'network'
        ? { bg: colors.secondaryContainer, fg: colors.onSecondaryContainer }
        : category === 'data'
          ? { bg: colors.tertiaryContainer, fg: colors.onTertiaryContainer }
          : { bg: colors.surfaceContainer, fg: colors.onSurfaceVariant };
  return (
    <View
      testID={testID}
      accessibilityLabel={`Category: ${CATEGORY_LABELS[category]}`}
      style={[styles.chip, { backgroundColor: palette.bg }]}
    >
      <Text style={[type.labelSm, { color: palette.fg }]}>{CATEGORY_LABELS[category]}</Text>
    </View>
  );
}

export default function AdminIssuesScreen() {
  const { colors } = useTheme();
  const role = useAuthStore((s) => s.identity?.role);
  const allowed = !!role && ADMIN_ROLES.includes(role);
  const [filter, setFilter] = useState<Category | ''>('');
  const [expandedId, setExpandedId] = useState<number | null>(null);
  const { data, isLoading, isError, refetch } = useIssueReports(allowed);

  const reports = data ?? [];
  const visible = filter === '' ? reports : reports.filter((report) => report.category === filter);

  if (!allowed) {
    return (
      <Screen title="Issue reports" testID="admin-issues">
        <EmptyState
          icon="lock-outline"
          title="Administrators only"
          message="Issue reports are read by the technical administrators and the operations manager."
          testID="admin-issues-forbidden"
        />
      </Screen>
    );
  }

  return (
    <Screen title="Issue reports" testID="admin-issues">
      <View style={styles.header}>
        <Text style={[type.bodySm, { color: colors.onSurfaceVariant }]}>
          Every technical problem the users of this SACCO filed, newest first.
        </Text>
        <SecondaryButton
          title="Refresh"
          onPress={() => void refetch()}
          testID="admin-issues-refresh"
        />
      </View>

      <View testID="admin-issues-filters" style={styles.filters}>
        {FILTERS.map((option) => {
          const selected = filter === option.key;
          return (
            <Pressable
              key={option.key || 'all'}
              testID={`admin-issue-filter-${option.key || 'all'}`}
              accessibilityRole="button"
              accessibilityLabel={`Filter: ${option.label}`}
              accessibilityState={{ selected }}
              onPress={() => {
                setFilter(option.key);
                // A row that is expanded under another filter would vanish
                // mid-read, so the expansion is dropped with the filter.
                setExpandedId(null);
              }}
              style={[
                styles.chip,
                {
                  borderColor: selected ? colors.primary : colors.outlineVariant,
                  backgroundColor: selected ? colors.primaryContainer : 'transparent',
                },
              ]}
            >
              <Text
                style={[
                  type.labelSm,
                  { color: selected ? colors.onPrimaryContainer : colors.onSurfaceVariant },
                ]}
              >
                {option.label}
              </Text>
            </Pressable>
          );
        })}
      </View>

      {isLoading ? (
        <LoadingState label="Loading issue reports…" testID="admin-issues-loading" />
      ) : isError || !data ? (
        <ErrorState
          message="Could not load the issue reports."
          onRetry={() => void refetch()}
          testID="admin-issues-error"
        />
      ) : reports.length === 0 ? (
        <EmptyState
          icon="check-circle-outline"
          title="No issue reports"
          message="No issue reports yet — the technical team sees them here as soon as they are filed"
          testID="admin-issues-empty"
        />
      ) : visible.length === 0 ? (
        <EmptyState
          icon="filter-remove-outline"
          title={`No ${filter} reports`}
          message="Nothing has been filed in this category yet."
          testID="admin-issues-filter-empty"
        />
      ) : (
        <View testID="admin-issues-list" style={styles.list}>
          {visible.map((report) => {
            const expanded = expandedId === report.id;
            return (
              <Pressable
                key={report.id}
                testID={`admin-issue-row-${report.id}`}
                accessibilityRole="button"
                accessibilityLabel={`${CATEGORY_LABELS[report.category]}: ${report.subject}`}
                accessibilityState={{ expanded }}
                onPress={() => setExpandedId(expanded ? null : report.id)}
                style={({ pressed }) => [
                  styles.row,
                  {
                    backgroundColor: pressed ? colors.surfaceContainerLow : colors.card,
                    borderColor: colors.outlineVariant,
                  },
                ]}
              >
                <View style={styles.rowHead}>
                  <CategoryChip
                    category={report.category}
                    testID={`admin-issue-category-${report.id}`}
                  />
                  <Text
                    testID={`admin-issue-time-${report.id}`}
                    style={[type.labelSm, { color: colors.onSurfaceVariant }]}
                  >
                    {relativeAge(report.created_at)}
                  </Text>
                </View>
                <Text
                  testID={`admin-issue-subject-${report.id}`}
                  numberOfLines={2}
                  style={[type.labelMd, { color: colors.onSurface }]}
                >
                  {report.subject}
                </Text>
                <Text
                  testID={`admin-issue-reporter-${report.id}`}
                  style={[type.bodySm, { color: colors.onSurfaceVariant }]}
                >
                  {report.reporter_name?.trim() || `User ${report.user_id}`}
                </Text>
                {expanded ? (
                  <View style={[styles.details, { borderTopColor: colors.outlineVariant }]}>
                    <Text
                      testID={`admin-issue-details-${report.id}`}
                      style={[type.bodySm, { color: colors.onSurface }]}
                    >
                      {report.details}
                    </Text>
                    {report.app_version || report.device ? (
                      <View testID={`admin-issue-meta-${report.id}`} style={styles.meta}>
                        {report.app_version ? (
                          <Text style={[type.bodySm, { color: colors.onSurfaceVariant }]}>
                            {`App ${report.app_version}`}
                          </Text>
                        ) : null}
                        {report.device ? (
                          <Text style={[type.bodySm, { color: colors.onSurfaceVariant }]}>
                            {`Device ${report.device}`}
                          </Text>
                        ) : null}
                      </View>
                    ) : null}
                  </View>
                ) : null}
              </Pressable>
            );
          })}
        </View>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: spacing.sm,
    marginBottom: spacing.md,
  },
  filters: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm, marginBottom: spacing.md },
  chip: {
    borderWidth: 1,
    borderRadius: radius.full,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.xs,
  },
  list: { gap: spacing.sm },
  row: {
    gap: spacing.xs,
    padding: spacing.md,
    borderWidth: 1,
    borderRadius: radius.base,
  },
  rowHead: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  details: {
    gap: spacing.xs,
    marginTop: spacing.sm,
    paddingTop: spacing.sm,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  meta: { gap: 2 },
});

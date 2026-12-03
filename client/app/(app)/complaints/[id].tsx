// Complaint ticket detail. Customers see their own ticket read-only; staff get
// the workflow actions, gated on the status so only transitions the server's
// forward-only machine permits (open/assigned → assigned → responded → closed)
// are offered.
import React from 'react';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { View, Text, Pressable, StyleSheet } from 'react-native';
import {
  Screen,
  Card,
  DataRow,
  PrimaryButton,
  SecondaryButton,
  FormField,
  ErrorState,
  LoadingState,
  Snackbar,
} from '../../../src/components';
import { useTheme } from '../../../src/theme/ThemeProvider';
import { radius, spacing, type } from '../../../src/theme/tokens';
import {
  useComplaint,
  useComplaintAssignees,
  useStaffComplaint,
} from '../../../src/features/complaints/useComplaints';
import { useAuthStore } from '../../../src/lib/auth/authStore';
import { endpoints } from '../../../src/lib/api/endpoints';
import { apiErrorMessage } from '../../../src/lib/api/client';

export default function ComplaintDetailScreen() {
  const { id: rawId } = useLocalSearchParams<{ id: string }>();
  const id = Number(rawId);
  const router = useRouter();
  const { colors } = useTheme();
  const role = useAuthStore((s) => s.identity?.role);
  const isOps = role === 'parcel_ops_manager';
  const isStaff = isOps || role === 'depot_handler';

  // Customers read the "my" endpoint; staff the ops endpoint, scoped by role.
  const customerQuery = useComplaint(id, !isStaff);
  const staffQuery = useStaffComplaint(id, isStaff);
  const { data, isLoading, isError, refetch } = isStaff ? staffQuery : customerQuery;

  const [busy, setBusy] = React.useState(false);
  const [notice, setNotice] = React.useState<string | null>(null);
  const [picked, setPicked] = React.useState<string | null>(null);
  const [response, setResponse] = React.useState('');
  const [resolution, setResolution] = React.useState('');

  // The manager's chip overrides the current handler until the ticket is saved.
  const assignee = picked ?? (data?.assigned_to ? String(data.assigned_to) : null);

  const status = data?.status;
  const canAssign = isOps && (status === 'open' || status === 'assigned');
  const canRespond = isStaff && status === 'assigned';
  const canClose = isStaff && status === 'responded';
  const assignees = useComplaintAssignees(canAssign);

  async function patch(input: {
    action: 'assign' | 'respond' | 'close';
    assigned_to?: number;
    response?: string;
    resolution?: string;
  }) {
    setBusy(true);
    setNotice(null);
    try {
      await endpoints.patchComplaint(id, input);
      await refetch();
    } catch (error) {
      setNotice(apiErrorMessage(error));
    } finally {
      setBusy(false);
    }
  }

  async function assign() {
    if (!assignee) return;
    await patch({ action: 'assign', assigned_to: Number(assignee) });
    setPicked(null);
  }

  return (
    <Screen title={data?.ticket ?? 'Complaint'} onBack={() => router.back()} testID="complaint-detail">
      {isLoading ? (
        <LoadingState label="Loading complaint…" testID="complaint-loading" />
      ) : isError || !data ? (
        <ErrorState
          message="Could not load this complaint."
          onRetry={() => void refetch()}
          testID="complaint-error"
        />
      ) : (
        <View style={{ gap: spacing.md }}>
          <Card testID="complaint-ticket">
            <DataRow label="Ticket" value={data.ticket} testID="complaint-ticket-id" />
            <DataRow label="Status" value={data.status} testID="complaint-status" />
            <DataRow label="Parcel" value={data.parcel_code} />
            <DataRow label="Issue" value={data.issue_type} />
            {data.description ? <DataRow label="Description" value={data.description} /> : null}
            {isStaff && data.raised_by_name ? (
              <DataRow label="Raised by" value={data.raised_by_name} testID="complaint-raised-by" />
            ) : null}
            {isStaff && data.raised_by_phone ? (
              <DataRow label="Customer phone" value={data.raised_by_phone} testID="complaint-raised-by-phone" />
            ) : null}
            {isStaff ? (
              <DataRow
                label="Assigned to"
                value={data.assigned_to_name ?? 'Unassigned'}
                testID="complaint-assigned-to"
              />
            ) : data.assigned_to_name ? (
              <DataRow label="Assigned to" value={data.assigned_to_name} />
            ) : null}
            {data.response ? <DataRow label="Response" value={data.response} /> : null}
            {data.resolution ? <DataRow label="Resolution" value={data.resolution} /> : null}
          </Card>

          {/* The parcel's custody trail is the evidence a complaint is worked against. */}
          {isStaff ? (
            <SecondaryButton
              title="Open parcel"
              onPress={() =>
                router.push({ pathname: '/parcels/[code]', params: { code: data.parcel_code } })
              }
              fullWidth
              testID="complaint-open-parcel"
            />
          ) : null}

          {canAssign ? (
            <Card testID="complaint-assign-panel">
              <Text style={[type.labelMd, { color: colors.onSurface, marginBottom: spacing.sm }]}>
                Delegate to a depot handler
              </Text>
              {(assignees.data ?? []).length === 0 ? (
                <Text
                  testID="complaint-assignee-empty"
                  style={[type.bodySm, { color: colors.onSurfaceVariant, marginBottom: spacing.md }]}
                >
                  No depot handlers are available to take this ticket yet.
                </Text>
              ) : (
                <View style={styles.chips}>
                  {(assignees.data ?? []).map((a) => {
                    const selected = assignee === String(a.id);
                    return (
                      <Pressable
                        key={a.id}
                        testID={`complaint-assignee-${a.id}`}
                        accessibilityRole="button"
                        accessibilityLabel={`Assign to ${a.name}`}
                        accessibilityState={{ selected }}
                        disabled={busy}
                        onPress={() => setPicked(String(a.id))}
                        style={[
                          styles.chip,
                          {
                            borderColor: selected ? colors.primary : colors.outlineVariant,
                            backgroundColor: selected ? colors.surfaceContainer : colors.card,
                          },
                        ]}
                      >
                        <Text
                          style={[type.labelSm, { color: selected ? colors.primary : colors.onSurfaceVariant }]}
                        >
                          {a.name}
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>
              )}
              <PrimaryButton
                title="Assign ticket"
                onPress={() => void assign()}
                disabled={busy || !assignee}
                fullWidth
                testID="complaint-action-assign"
              />
            </Card>
          ) : null}

          {canRespond ? (
            <Card testID="complaint-respond-panel">
              <Text style={[type.labelMd, { color: colors.onSurface, marginBottom: spacing.sm }]}>
                Respond to the customer
              </Text>
              <FormField
                label="Response"
                value={response}
                onChangeText={setResponse}
                placeholder="What was done?"
                multiline
                autoCapitalize="sentences"
                testID="complaint-response"
              />
              <PrimaryButton
                title="Send response"
                onPress={() => void patch({ action: 'respond', response: response.trim() })}
                disabled={busy || !response.trim()}
                fullWidth
                testID="complaint-action-respond"
              />
            </Card>
          ) : null}

          {canClose ? (
            <Card testID="complaint-close-panel">
              <Text style={[type.labelMd, { color: colors.onSurface, marginBottom: spacing.sm }]}>
                Record the resolution
              </Text>
              <FormField
                label="Resolution"
                value={resolution}
                onChangeText={setResolution}
                placeholder="How was it resolved?"
                multiline
                autoCapitalize="sentences"
                testID="complaint-resolution"
              />
              <PrimaryButton
                title="Close ticket"
                onPress={() => void patch({ action: 'close', resolution: resolution.trim() })}
                disabled={busy || !resolution.trim()}
                fullWidth
                testID="complaint-action-close"
              />
            </Card>
          ) : null}

          <Snackbar
            message={notice ?? ''}
            visible={!!notice}
            onDismiss={() => setNotice(null)}
            testID="complaint-snackbar"
          />
        </View>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm, marginBottom: spacing.md },
  chip: {
    borderWidth: 1,
    borderRadius: radius.full,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.xs,
  },
});

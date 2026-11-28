// Packet S10 — complaint ticket detail.
//
// Customers see the read-only ticket; ops managers and depot handlers also get
// the forward-only workflow actions (assign → respond → close). The role gate
// is client-side for the UI only — the server enforces the same rule on
// PATCH /v1/complaints/:id, so hiding a button is a courtesy, not the control.
import React from 'react';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { View, Text, StyleSheet } from 'react-native';
import {
  Screen,
  Card,
  DataRow,
  PrimaryButton,
  SecondaryButton,
  ErrorState,
  LoadingState,
  Snackbar,
} from '../../../src/components';
import { useTheme } from '../../../src/theme/ThemeProvider';
import { spacing, type } from '../../../src/theme/tokens';
import { useComplaint } from '../../../src/features/complaints/useComplaints';
import { useAuthStore } from '../../../src/lib/auth/authStore';
import { endpoints } from '../../../src/lib/api/endpoints';
import { apiErrorMessage } from '../../../src/lib/api/client';

// Mirrors the server's complaint workflow (api.md §5). Kept here so the UI and
// the contract cannot drift apart silently.
const ACTION_ROLES = ['parcel_ops_manager', 'depot_handler'];

export default function ComplaintDetailScreen() {
  const { id: rawId } = useLocalSearchParams<{ id: string }>();
  const id = Number(rawId);
  const router = useRouter();
  const { colors } = useTheme();
  const role = useAuthStore((s) => s.identity?.role);
  const canAct = !!role && ACTION_ROLES.includes(role);
  const { data, isLoading, isError, refetch } = useComplaint(id);
  const [busy, setBusy] = React.useState(false);
  const [notice, setNotice] = React.useState<string | null>(null);

  async function act(action: 'assign' | 'respond' | 'close') {
    setBusy(true);
    setNotice(null);
    try {
      await endpoints.patchComplaint(id, { action });
      await refetch();
    } catch (error) {
      setNotice(apiErrorMessage(error));
    } finally {
      setBusy(false);
    }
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
            {data.response ? <DataRow label="Response" value={data.response} /> : null}
            {data.resolution ? <DataRow label="Resolution" value={data.resolution} /> : null}
            {data.assigned_to_name ? (
              <DataRow label="Assigned to" value={data.assigned_to_name} />
            ) : null}
          </Card>
          {canAct ? (
            <View style={styles.actions}>
              <PrimaryButton
                title="Assign"
                onPress={() => void act('assign')}
                disabled={busy}
                testID="complaint-action-assign"
              />
              <SecondaryButton
                title="Respond"
                onPress={() => void act('respond')}
                disabled={busy}
                testID="complaint-action-respond"
              />
              <SecondaryButton
                title="Close"
                onPress={() => void act('close')}
                disabled={busy}
                testID="complaint-action-close"
              />
            </View>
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
  actions: { flexDirection: 'row', gap: spacing.sm },
});
// Packet S13 — loss report (owner/ops full custody evidence).
// Read-heavy screen cloned from exemplar A (parcels/[code].tsx). Unlike public
// tracking, this projection INCLUDES actor identity (actor_name/actor_role) —
// that is the whole point of a loss report: verifiable custody evidence.
import React from 'react';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { View, Text, StyleSheet } from 'react-native';
import {
  Screen,
  Timeline,
  ErrorState,
  LoadingState,
  Card,
  DataRow,
} from '../../../src/components';
import { useTheme } from '../../../src/theme/ThemeProvider';
import { spacing, type } from '../../../src/theme/tokens';
import { useLossReport } from '../../../src/features/loss/useLossReport';

export default function LossReportScreen() {
  const { code = '' } = useLocalSearchParams<{ code: string }>();
  const router = useRouter();
  const { colors } = useTheme();
  const { data, isLoading, isError, refetch } = useLossReport(code);

  // Map the report's captured_at onto the Timeline's `at` field and carry actor
  // identity through so the Timeline renders "name · role" per custody event.
  const timeline = (data?.timeline ?? []).map((entry) => ({
    id: `${entry.event_type}-${entry.captured_at ?? ''}`,
    event_type: entry.event_type,
    actor_name: entry.actor_name,
    actor_role: entry.actor_role,
    at: entry.captured_at,
  }));

  return (
    <Screen
      title={data?.parcel.code ?? code}
      onBack={() => router.back()}
      testID="loss-report-screen"
    >
      {isLoading ? (
        <LoadingState label="Loading loss report…" testID="loss-loading" />
      ) : isError || !data ? (
        // testID="loss" makes ErrorState derive the required `loss-retry` testID.
        <ErrorState
          message="Could not load the loss report."
          onRetry={() => void refetch()}
          testID="loss"
        />
      ) : (
        <View testID="loss-content" style={styles.content}>
          <Card testID="loss-parcel">
            <DataRow label="Parcel code" value={data.parcel.code} testID="loss-parcel-code" />
            <DataRow label="Sender" value={data.parcel.sender_name} testID="loss-sender" />
            <DataRow label="Sender phone" value={data.parcel.sender_phone} testID="loss-sender-phone" />
            <DataRow label="Recipient" value={data.parcel.recipient_name} testID="loss-recipient" />
            <DataRow label="Recipient phone" value={data.parcel.recipient_phone} testID="loss-recipient-phone" />
            <DataRow
              label="Route"
              value={`${data.parcel.route.origin} → ${data.parcel.route.destination}`}
              testID="loss-route"
            />
            <DataRow label="Created" value={data.parcel.created_at} testID="loss-created" />
          </Card>

          {data.booking ? (
            <Card testID="loss-booking">
              <DataRow label="Size class" value={data.booking.size_class} testID="loss-size-class" />
              <DataRow label="Charge" value={String(data.booking.charge)} testID="loss-charge" />
              {data.booking.payment_confirmed_at ? (
                <DataRow
                  label="Payment confirmed"
                  value={data.booking.payment_confirmed_at}
                  testID="loss-payment-confirmed"
                />
              ) : null}
            </Card>
          ) : null}

          <Text style={[type.headlineSm, { color: colors.onSurface }]}>Custody timeline</Text>
          <Timeline events={timeline} testID="loss-timeline" />

          <Text
            testID="loss-source"
            accessibilityLabel="Report source and generation time"
            style={[type.bodySm, { color: colors.onSurfaceVariant }]}
          >
            {`Source: immutable custody log · Generated ${data.generated_at}`}
          </Text>
        </View>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  content: { gap: spacing.md },
});

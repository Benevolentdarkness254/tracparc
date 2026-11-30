// Packet S13 — loss report (owner/ops full custody evidence).
// Read-heavy screen cloned from exemplar A (parcels/[code].tsx). Unlike public
// tracking, this projection INCLUDES actor identity (actor_name/actor_role) —
// that is the whole point of a loss report: verifiable custody evidence.
import React, { useState } from 'react';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { View, Text, StyleSheet } from 'react-native';
import {
  Screen,
  Timeline,
  ErrorState,
  LoadingState,
  Card,
  DataRow,
  FormField,
  PrimaryButton,
  SecondaryButton,
} from '../../../src/components';
import { useTheme } from '../../../src/theme/ThemeProvider';
import { spacing, type } from '../../../src/theme/tokens';
import { useLossReport } from '../../../src/features/loss/useLossReport';
import { requestOtp, verifyStepUp, getMyCredentials } from '../../../src/lib/api/auth';
import { apiErrorCode } from '../../../src/lib/api/client';

export default function LossReportScreen() {
  const { code = '' } = useLocalSearchParams<{ code: string }>();
  const router = useRouter();
  const { colors } = useTheme();
  const { data, isLoading, isError, error, refetch } = useLossReport(code);
  const [otpCode, setOtpCode] = useState('');
  const [sending, setSending] = useState(false);
  const [codeSent, setCodeSent] = useState(false);
  const [verifying, setVerifying] = useState(false);
  const [stepUpError, setStepUpError] = useState<string | null>(null);

  const stepUpRequired = apiErrorCode(error)?.code === 'step_up_required';

  async function onSendCode() {
    setSending(true);
    setStepUpError(null);
    try {
      const creds = await getMyCredentials();
      await requestOtp(creds.phone);
      setCodeSent(true);
    } catch (err) {
      setStepUpError(apiErrorCode(err).message);
    } finally {
      setSending(false);
    }
  }

  async function onVerify() {
    setVerifying(true);
    setStepUpError(null);
    try {
      const creds = await getMyCredentials();
      await verifyStepUp(creds.phone, otpCode);
      setCodeSent(false);
      setOtpCode('');
      await refetch();
    } catch (err) {
      setStepUpError(apiErrorCode(err).message);
    } finally {
      setVerifying(false);
    }
  }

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
      ) : stepUpRequired ? (
        <View style={styles.stepUp}>
          <Text style={[type.headlineSm, { color: colors.onSurface }]}>Verification required</Text>
          <Text style={[type.bodyMd, { color: colors.onSurfaceVariant }]}>
            Loss reports are sensitive. We&apos;ll send a one-time code to your phone to confirm it&apos;s you.
          </Text>
          {!codeSent ? (
            <PrimaryButton
              title="Send code"
              onPress={onSendCode}
              loading={sending}
              disabled={sending}
              fullWidth
              testID="loss-stepup-send"
            />
          ) : (
            <>
              <FormField
                label="6-digit code"
                placeholder="123456"
                value={otpCode}
                onChangeText={(v) => setOtpCode(v.replace(/\D/g, '').slice(0, 6))}
                keyboardType="number-pad"
                required
                error={stepUpError ?? undefined}
                testID="loss-stepup-code"
              />
              <PrimaryButton
                title="Verify and view report"
                onPress={onVerify}
                loading={verifying}
                disabled={verifying || otpCode.length !== 6}
                fullWidth
                testID="loss-stepup-verify"
              />
            </>
          )}
          {stepUpError && !codeSent ? (
            <Text style={[type.bodySm, { color: colors.error }]}>{stepUpError}</Text>
          ) : null}
          <SecondaryButton title="Go back" onPress={() => router.back()} testID="loss-stepup-back" />
        </View>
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
  stepUp: { gap: spacing.md },
});

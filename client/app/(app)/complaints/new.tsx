// Raise a complaint — DIRECT API write (like parcel registration): the server
// allocates the C-0001 ticket id, so there is nothing to queue in the outbox.
// Contract: POST /v1/complaints (api.md §5). On success we show the returned
// ticket verbatim rather than guessing an id locally.
import React, { useState } from 'react';
import { View, Text, StyleSheet, ScrollView, Pressable } from 'react-native';
import { useRouter } from 'expo-router';
import {
  Screen,
  FormField,
  PrimaryButton,
  SecondaryButton,
  DataRow,
  Snackbar,
} from '../../../src/components';
import { useTheme } from '../../../src/theme/ThemeProvider';
import { radius, spacing, type } from '../../../src/theme/tokens';
import { endpoints } from '../../../src/lib/api/endpoints';
import { apiErrorMessage } from '../../../src/lib/api/client';

const ISSUE_TYPES = ['lost', 'delayed', 'damaged', 'wrong_recipient', 'other'] as const;
type IssueType = (typeof ISSUE_TYPES)[number];

const issueLabel: Record<IssueType, string> = {
  lost: 'Lost',
  delayed: 'Delayed',
  damaged: 'Damaged',
  wrong_recipient: 'Wrong recipient',
  other: 'Other',
};

// Keep the ticket shape tied to the endpoint's declared response.
type Ticket = Awaited<ReturnType<typeof endpoints.raiseComplaint>>;

export default function NewComplaint() {
  const router = useRouter();
  const { colors } = useTheme();
  const [parcelCode, setParcelCode] = useState('');
  const [issueType, setIssueType] = useState<IssueType>('lost');
  const [description, setDescription] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [ticket, setTicket] = useState<Ticket | null>(null);

  const valid = parcelCode.trim().length > 0;

  async function submit() {
    if (!valid) {
      setError('Enter the parcel code.');
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const created = await endpoints.raiseComplaint({
        parcel_code: parcelCode.trim(),
        issue_type: issueType,
        ...(description.trim() ? { description: description.trim() } : {}),
      });
      setTicket(created);
    } catch (e) {
      setError(apiErrorMessage(e));
    } finally {
      setSaving(false);
    }
  }

  function reset() {
    setParcelCode('');
    setIssueType('lost');
    setDescription('');
    setTicket(null);
    setError(null);
  }

  return (
    <Screen title="Raise a complaint" onBack={() => router.back()} testID="complaint-new">
      {ticket ? (
        <View testID="complaint-success" style={styles.stack}>
          <View testID="complaint-ticket" accessibilityLabel={`Complaint ticket ${ticket.ticket}`}>
            <Text style={[type.headlineSm, { color: colors.onSurface }]}>
              Ticket {ticket.ticket}
            </Text>
            <Text style={[type.bodySm, { color: colors.onSurfaceVariant }]}>
              Keep this ticket to follow up on your complaint.
            </Text>
            <DataRow label="Parcel" value={ticket.parcel_code} testID="complaint-ticket-parcel" />
            <DataRow label="Issue" value={ticket.issue_type} testID="complaint-ticket-issue" />
            <DataRow label="Status" value={ticket.status} testID="complaint-ticket-status" />
          </View>
          <PrimaryButton title="Raise another" onPress={reset} fullWidth testID="complaint-again" />
          <SecondaryButton
            title="Back to complaints"
            onPress={() => router.push('/complaints')}
            fullWidth
            testID="complaint-done"
          />
        </View>
      ) : (
        <ScrollView testID="complaint-new-form" keyboardShouldPersistTaps="handled">
          <FormField
            label="Parcel code"
            value={parcelCode}
            onChangeText={setParcelCode}
            placeholder="e.g. TP-TEST01"
            autoCapitalize="characters"
            required
            testID="complaint-new-parcel"
          />
          <Text style={[type.labelSm, { color: colors.onSurfaceVariant, marginBottom: spacing.xs }]}>
            Issue type *
          </Text>
          <View style={styles.chips}>
            {ISSUE_TYPES.map((option) => {
              const selected = option === issueType;
              return (
                <Pressable
                  key={option}
                  testID={`complaint-new-issue-${option}`}
                  accessibilityRole="button"
                  accessibilityLabel={`Issue: ${issueLabel[option]}`}
                  accessibilityState={{ selected }}
                  onPress={() => setIssueType(option)}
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
                    {issueLabel[option]}
                  </Text>
                </Pressable>
              );
            })}
          </View>
          <FormField
            label="Description"
            value={description}
            onChangeText={setDescription}
            placeholder="What happened?"
            multiline
            autoCapitalize="sentences"
            testID="complaint-new-description"
          />
          <PrimaryButton
            title="Submit complaint"
            onPress={() => void submit()}
            loading={saving}
            disabled={!valid || saving}
            fullWidth
            testID="complaint-submit"
          />
        </ScrollView>
      )}
      <Snackbar
        message={error ?? ''}
        visible={!!error}
        onDismiss={() => setError(null)}
        testID="complaint-new-error"
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  stack: { gap: spacing.md },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm, marginBottom: spacing.md },
  chip: {
    borderWidth: 1,
    borderRadius: radius.full,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
  },
});

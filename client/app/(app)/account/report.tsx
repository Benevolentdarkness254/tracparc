// Report a technical issue.
//
// An issue report is NOT a custody record: it never enters the parcel event
// log and it does not change any parcel. It goes to the technical
// administrators of the SACCO, who read it from the admin side. There is no
// offline queue for it — a support report that sits silently on a device for
// days is worse than one the user was told failed.
import React, { useState } from 'react';
import { Platform, StyleSheet, Text, View } from 'react-native';
import Constants from 'expo-constants';
import { useRouter } from 'expo-router';
import {
  FormField,
  PrimaryButton,
  Screen,
  SecondaryButton,
  SelectField,
} from '../../../src/components';
import { useTheme } from '../../../src/theme/ThemeProvider';
import { spacing, type } from '../../../src/theme/tokens';
import { endpoints } from '../../../src/lib/api/endpoints';
import { apiErrorMessage } from '../../../src/lib/api/client';

const CATEGORIES = [
  { label: 'Something is broken', value: 'bug' },
  { label: 'Network or sync problem', value: 'network' },
  { label: 'The data shown is wrong', value: 'data' },
  { label: 'Something else', value: 'other' },
];

export default function ReportIssueScreen() {
  const router = useRouter();
  const { colors } = useTheme();
  const [category, setCategory] = useState<string>('bug');
  const [subject, setSubject] = useState('');
  const [details, setDetails] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sentId, setSentId] = useState<number | null>(null);

  async function submit() {
    if (!subject.trim() || !details.trim()) {
      setError('Give the problem a subject and describe what happened.');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const receipt = await endpoints.postIssueReport({
        category: category as 'bug' | 'network' | 'data' | 'other',
        subject: subject.trim(),
        details: details.trim(),
        app_version: Constants.expoConfig?.version ?? undefined,
        device: `${Platform.OS} ${String(Platform.Version)}`,
      });
      setSentId(receipt.id);
    } catch (err) {
      setError(
        apiErrorMessage(err) ??
          'The report could not be sent. Check your connection and try again.',
      );
    } finally {
      setBusy(false);
    }
  }

  if (sentId !== null) {
    return (
      <Screen title="Report an issue" onBack={() => router.back()} testID="report-screen">
        <View style={styles.done}>
          <Text testID="report-sent" style={[type.headlineSm, { color: colors.onSurface }]}>
            Thank you — the technical team can see your report.
          </Text>
          <Text testID="report-sent-id" style={[type.bodyMd, { color: colors.onSurfaceVariant }]}>
            Reference {sentId}. Keep it for any follow-up with support.
          </Text>
          <SecondaryButton
            title="Back to account"
            onPress={() => router.push('/account')}
            fullWidth
            testID="report-back"
          />
        </View>
      </Screen>
    );
  }

  return (
    <Screen title="Report an issue" onBack={() => router.back()} testID="report-screen">
      <View style={styles.form}>
        <SelectField
          label="What kind of problem?"
          value={category}
          options={CATEGORIES}
          onSelect={setCategory}
          testID="report-category"
        />
        <FormField
          label="Subject"
          value={subject}
          onChangeText={setSubject}
          placeholder="The outbox will not sync"
          required
          testID="report-subject"
        />
        <FormField
          label="What happened?"
          value={details}
          onChangeText={setDetails}
          placeholder="What you did, what you expected, and what the app showed."
          multiline
          required
          testID="report-details"
        />
        {error ? (
          <Text testID="report-error" style={[type.bodyMd, { color: colors.error }]}>
            {error}
          </Text>
        ) : null}
        <PrimaryButton
          title={busy ? 'Sending…' : 'Send report'}
          onPress={() => void submit()}
          loading={busy}
          disabled={busy}
          fullWidth
          testID="report-submit"
        />
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  form: {
    gap: spacing.md,
    paddingBottom: spacing.xl,
  },
  done: {
    gap: spacing.md,
    paddingVertical: spacing.lg,
    paddingBottom: spacing.xl,
  },
});

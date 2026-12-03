// Accept a staff invitation (D19), in two steps on one screen.
//
// A SACCO role is operational authority, so it is never self-served: the token
// comes from an ops manager or TracPrac's tech admin, and the code is sent to
// the INVITATION's phone. Holding a forwarded link is therefore not enough —
// whoever can read that phone can accept, nobody else.
//
// The token is read from the link (?token=…) and kept in the URL, so a reload
// or a pasted link behaves the same. It is a capability, not a secret to type.
import React, { useState } from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Screen, FormField, PrimaryButton, Snackbar, SecondaryButton } from '../../src/components';
import { useTheme } from '../../src/theme/ThemeProvider';
import { spacing, type } from '../../src/theme/tokens';
import { acceptInvitation, requestInvitationOtp } from '../../src/lib/api/onboarding';
import { apiErrorMessage } from '../../src/lib/api/client';
import { roleLabel } from '../../src/lib/roleLabels';

const CODE_LENGTH = 6;

export default function StaffAccept() {
  const { token = '' } = useLocalSearchParams<{ token?: string }>();
  const router = useRouter();
  const { colors } = useTheme();
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [hint, setHint] = useState<string | null>(null);

  function onChange(value: string) {
    setCode(value.replace(/\D/g, '').slice(0, CODE_LENGTH));
  }

  async function onSend() {
    if (!token) {
      setError('This invitation link is missing its token — ask for a new one.');
      return;
    }
    setSending(true);
    setError(null);
    try {
      const receipt = await requestInvitationOtp(token);
      setHint(`${receipt.sacco_name} · ${roleLabel(receipt.role)} · ${receipt.phone_hint}`);
      setNotice('A code is on its way to the invited number.');
    } catch (err) {
      setError(apiErrorMessage(err));
    } finally {
      setSending(false);
    }
  }

  async function onAccept() {
    if (code.length !== CODE_LENGTH) {
      setError(`Enter the ${CODE_LENGTH}-digit code`);
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await acceptInvitation(token, code);
      // The root gate routes an authenticated session; nothing else to do here.
    } catch (err) {
      setError(apiErrorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Screen title="Accept invitation" testID="staff-accept-screen">
      <View style={styles.container}>
        <Text style={[type.headlineSm, { color: colors.onSurface }]}>Join as staff</Text>
        <Text style={[type.bodyMd, { color: colors.onSurfaceVariant }]}>
          We send a code to the number this invitation was issued for. Enter it below to take up the
          role.
        </Text>
        {hint ? (
          <Text testID="staff-accept-hint" style={[type.bodySm, { color: colors.onSurfaceVariant }]}>
            {hint}
          </Text>
        ) : null}

        <PrimaryButton
          title={sending ? 'Sending…' : hint ? 'Send a new code' : 'Send my code'}
          onPress={onSend}
          loading={sending}
          disabled={sending || !token}
          fullWidth
          testID="staff-accept-send"
        />
        <FormField
          label="6-digit code"
          placeholder="123456"
          value={code}
          onChangeText={onChange}
          keyboardType="number-pad"
          required
          error={error ?? undefined}
          testID="staff-accept-code"
        />
        <PrimaryButton
          title="Accept and sign in"
          onPress={onAccept}
          loading={busy}
          disabled={busy || code.length !== CODE_LENGTH}
          fullWidth
          testID="staff-accept-submit"
        />
        <SecondaryButton
          title="Back to sign in"
          onPress={() => router.replace('/login')}
          fullWidth
          testID="staff-accept-back"
        />
      </View>
      <Snackbar
        message={notice ?? ''}
        visible={!!notice}
        onDismiss={() => setNotice(null)}
        testID="staff-accept-snackbar"
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  container: { gap: spacing.md, paddingBottom: spacing.xl },
});
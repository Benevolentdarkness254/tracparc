// Accept a staff invitation (D19): the token is a capability read from the link
// (?token=…), and the code goes to the INVITATION's phone — a forwarded link
// alone is not enough.
import React, { useState } from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Screen, FormField, PrimaryButton, Snackbar, SecondaryButton } from '../../src/components';
import { useTheme } from '../../src/theme/ThemeProvider';
import { spacing, type } from '../../src/theme/tokens';
import { acceptInvitation, requestInvitationOtp } from '../../src/lib/api/onboarding';
import { getMyCredentials } from '../../src/lib/api/auth';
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
      // The invitation is accepted and the session is live. A first-time
      // staff member has no password, and the fresh `suv` from the
      // acceptance allows setting one; a returning member already has one.
      let needsPassword = false;
      try {
        const status = await getMyCredentials();
        needsPassword = !status.password_set;
      } catch {
        needsPassword = false; // never block the join on this lookup
      }
      router.replace(needsPassword ? '/set-password' : '/');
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
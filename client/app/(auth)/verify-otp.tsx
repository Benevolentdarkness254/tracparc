// Sign-in step 2: the one-time code, reduced to digits and capped at 6. First-time
// users go to /set-password; everyone else is routed by the root layout gate.
import React, { useState } from 'react';
import { View, StyleSheet } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Screen, FormField, PrimaryButton, Snackbar } from '../../src/components';
import { useTheme } from '../../src/theme/ThemeProvider';
import { spacing, type } from '../../src/theme/tokens';
import { verifyOtp, requestOtp, getMyCredentials } from '../../src/lib/api/auth';
import { apiErrorMessage } from '../../src/lib/api/client';

const CODE_LENGTH = 6;

export default function VerifyOtp() {
  const { phone = '' } = useLocalSearchParams<{ phone: string }>();
  const router = useRouter();
  const { colors } = useTheme();
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [resending, setResending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Digits only, capped at 6: the server accepts nothing else.
  function onChange(value: string) {
    setCode(value.replace(/\D/g, '').slice(0, CODE_LENGTH));
  }

  async function onSubmit() {
    if (code.length !== CODE_LENGTH) {
      setError(`Enter the ${CODE_LENGTH}-digit code`);
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await verifyOtp(phone, code);
      // First sign-in has no password yet: create one. A credential-read failure
      // must not block sign-in — the root gate still redirects.
      try {
        const creds = await getMyCredentials();
        if (!creds.password_set) {
          router.replace('/set-password');
          return;
        }
      } catch {
      }
    } catch (err) {
      setError(apiErrorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  async function onResend() {
    setResending(true);
    setNotice(null);
    try {
      await requestOtp(phone);
      setNotice('A new code is on its way.');
    } catch (err) {
      setError(apiErrorMessage(err));
    } finally {
      setResending(false);
    }
  }

  return (
    <Screen title="Verify code" onBack={() => router.back()} testID="verify-screen">
      <View style={styles.container}>
        <FormField
          label="6-digit code"
          placeholder="123456"
          value={code}
          onChangeText={onChange}
          keyboardType="number-pad"
          required
          error={error ?? undefined}
          testID="verify-code"
        />
        <PrimaryButton
          title="Verify"
          onPress={onSubmit}
          loading={busy}
          disabled={busy || code.length !== CODE_LENGTH}
          fullWidth
          testID="verify-submit"
        />
        <PrimaryButton
          title={resending ? 'Sending…' : 'Resend code'}
          onPress={onResend}
          disabled={resending}
          testID="verify-resend"
        />
        <Snackbar
          message={notice ?? ''}
          visible={!!notice}
          onDismiss={() => setNotice(null)}
          testID="verify-snackbar"
        />
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  container: { gap: spacing.md },
});
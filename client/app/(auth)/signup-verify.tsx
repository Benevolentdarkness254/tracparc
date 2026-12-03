// Customer self-onboarding (D18), step 2: one transaction creates the person and
// their belonging, so a dropped connection never leaves half an account. A new
// customer has no password, so the fresh `suv` routes to /set-password; a
// returning customer may already have one, so the server is asked first.
import React, { useState } from 'react';
import { View, StyleSheet } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Screen, FormField, PrimaryButton, Snackbar } from '../../src/components';
import { spacing } from '../../src/theme/tokens';
import { signupCustomer } from '../../src/lib/api/onboarding';
import { getMyCredentials, requestOtp } from '../../src/lib/api/auth';
import { apiErrorMessage } from '../../src/lib/api/client';

const CODE_LENGTH = 6;
// The consent text is versioned, not a checkbox: the server stamps the version agreed to.
const CONSENT_VERSION = '2026-12';

export default function SignupVerify() {
  const {
    phone = '',
    name = '',
    sacco_id: saccoIdParam = '',
  } = useLocalSearchParams<{ phone: string; name: string; sacco_id: string }>();
  const router = useRouter();
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [resending, setResending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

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
      await signupCustomer({
        phone,
        code,
        name,
        sacco_id: Number(saccoIdParam),
        consent_version: CONSENT_VERSION,
      });
      // Signup is idempotent per phone: a returning person keeps the account
      // they already have, and may already have a password. Ask the server
      // which case it is — routing a returning customer to the first-password
      // screen dead-ends on "current password is required".
      let needsPassword = false;
      try {
        const status = await getMyCredentials();
        needsPassword = !status.password_set;
      } catch {
        needsPassword = false; // never block the sign-in on this lookup
      }
      router.replace(needsPassword ? '/set-password' : '/');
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
      await requestOtp(phone, 'signup');
      setNotice('A new code is on its way.');
    } catch (err) {
      setError(apiErrorMessage(err));
    } finally {
      setResending(false);
    }
  }

  return (
    <Screen title="Verify your number" onBack={() => router.back()} testID="signup-verify-screen">
      <View style={styles.container}>
        <FormField
          label="6-digit code"
          placeholder="123456"
          value={code}
          onChangeText={onChange}
          keyboardType="number-pad"
          required
          error={error ?? undefined}
          testID="signup-verify-code"
        />
        <PrimaryButton
          title="Create my account"
          onPress={onSubmit}
          loading={busy}
          disabled={busy || code.length !== CODE_LENGTH}
          fullWidth
          testID="signup-verify-submit"
        />
        <PrimaryButton
          title={resending ? 'Sending…' : 'Resend code'}
          onPress={onResend}
          disabled={resending}
          testID="signup-verify-resend"
        />
        <Snackbar
          message={notice ?? ''}
          visible={!!notice}
          onDismiss={() => setNotice(null)}
          testID="signup-verify-snackbar"
        />
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  container: { gap: spacing.md },
});
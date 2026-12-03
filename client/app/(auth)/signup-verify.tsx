// Customer self-onboarding (D18), step 2: prove the phone and join.
//
// The code is spent by POST /v1/auth/signup/verify, which creates the person
// and their customer belonging in ONE transaction and returns the session, so
// a dropped connection can never leave half an account. A repeat signup on the
// same phone is a 200 with `created:false` — the existing role untouched.
//
// A new customer has no password yet, so the fresh `suv` on this token is what
// lets /set-password create one; that is why we route there rather than home.
import React, { useState } from 'react';
import { View, StyleSheet } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Screen, FormField, PrimaryButton, Snackbar } from '../../src/components';
import { spacing } from '../../src/theme/tokens';
import { signupCustomer } from '../../src/lib/api/onboarding';
import { requestOtp } from '../../src/lib/api/auth';
import { apiErrorMessage } from '../../src/lib/api/client';

const CODE_LENGTH = 6;
// The consent text is versioned, not a checkbox: the server stamps the version
// the customer agreed to, so "what did they agree to" stays answerable later.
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
      // The session is live; the root gate would redirect, but a new account
      // still needs a password while the token's verification is fresh.
      router.replace('/set-password');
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
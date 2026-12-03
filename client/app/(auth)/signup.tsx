// Customer self-onboarding (D18), step 1: who you are and which SACCO.
//
// A customer is the one role nobody authorises: the phone is the identity, the
// OTP proves it, and the belonging the server creates can only ever be
// `customer`. Step 2 (verify-otp) spends the code and adopts the session.
//
// The SACCO comes from the directory link (?sacco_id=…) and is shown, not
// retyped: the visitor picked it one screen ago, and a free-text id is how a
// parcel ends up filed under the wrong tenant.
import React, { useState } from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import {
  FormField,
  PrimaryButton,
  Screen,
  Snackbar,
  SecondaryButton,
} from '../../src/components';
import { useTheme } from '../../src/theme/ThemeProvider';
import { spacing, type } from '../../src/theme/tokens';
import { normalizeKePhone } from '../../src/lib/phone';
import { requestOtp } from '../../src/lib/api/auth';
import { apiErrorMessage } from '../../src/lib/api/client';
import { usePublicSacco } from '../../src/features/onboarding/useOnboarding';

// The consent text is versioned, not a checkbox: the server stamps the version
// the customer agreed to, so "what did they agree to" stays answerable later.
// (signup-verify.tsx sends it; the constant lives there with the exchange.)

export default function Signup() {
  const { sacco_id: saccoIdParam } = useLocalSearchParams<{ sacco_id?: string }>();
  const saccoId = Number(saccoIdParam);
  const router = useRouter();
  const { colors } = useTheme();
  const sacco = usePublicSacco(Number.isInteger(saccoId) && saccoId > 0 ? String(saccoId) : '');
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function onContinue() {
    const value = normalizeKePhone(phone);
    if (name.trim().length === 0) {
      setError('Enter your name');
      return;
    }
    if (!value) {
      setError('Enter a valid Kenyan phone number (+2547... or 07...)');
      return;
    }
    if (!Number.isInteger(saccoId) || saccoId <= 0) {
      setError('Choose a SACCO first');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      // The code is requested with purpose 'signup' so a sign-in code can never
      // be spent creating an account (and vice versa).
      await requestOtp(value, 'signup');
      router.push({
        pathname: '/signup-verify',
        params: { phone: value, name: name.trim(), sacco_id: String(saccoId) },
      });
    } catch (err) {
      setError(apiErrorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Screen title="Create your account" onBack={() => router.back()} testID="signup-screen">
      <View style={styles.container}>
        <Text style={[type.headlineSm, { color: colors.onSurface }]}>Your details</Text>
        {sacco.data ? (
          <Text testID="signup-sacco" style={[type.bodyMd, { color: colors.onSurfaceVariant }]}>
            Joining {sacco.data.name}
          </Text>
        ) : null}

        <FormField
          label="Full name"
          placeholder="Grace Wanjiru"
          value={name}
          onChangeText={setName}
          autoCapitalize="words"
          required
          testID="signup-name"
        />
        <FormField
          label="Phone number"
          placeholder="+254700000004 or 0700000004"
          value={phone}
          onChangeText={setPhone}
          keyboardType="phone-pad"
          required
          error={error ?? undefined}
          testID="signup-phone"
        />

        <Text style={[type.bodySm, { color: colors.onSurfaceVariant }]}>
          We send a one-time code to this number to prove it is yours. Your number is your account
          across every SACCO you use.
        </Text>

        <PrimaryButton
          title="Send my code"
          onPress={onContinue}
          loading={busy}
          disabled={busy || name.trim().length === 0 || phone.trim().length === 0}
          fullWidth
          testID="signup-submit"
        />
        <SecondaryButton
          title="Back to the SACCO list"
          onPress={() => router.replace('/saccos')}
          fullWidth
          testID="signup-back"
        />
      </View>
      <Snackbar message={error ?? ''} visible={!!error} onDismiss={() => setError(null)} testID="signup-snackbar" />
    </Screen>
  );
}

const styles = StyleSheet.create({
  container: { gap: spacing.md, paddingBottom: spacing.xl },
});
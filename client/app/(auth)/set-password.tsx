// First-time password creation (D10). Reached right after the OTP sign-in that
// authenticated this session — the access JWT carries a fresh `suv` claim, which
// the server requires before it will set a password with no existing hash.
// Minimum 8 characters, no composition rules (length beats theatre).
import React, { useState } from 'react';
import { View, StyleSheet } from 'react-native';
import { useRouter } from 'expo-router';
import { Screen, FormField, PrimaryButton, Snackbar } from '../../src/components';
import { setPassword } from '../../src/lib/api/auth';
import { apiErrorCode } from '../../src/lib/api/client';

const MIN_LENGTH = 8;

export default function SetPassword() {
  const router = useRouter();
  const [password, setPasswordValue] = useState('');
  const [confirm, setConfirm] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function onSubmit() {
    if (password.length < MIN_LENGTH) {
      setError(`Password must be at least ${MIN_LENGTH} characters`);
      return;
    }
    if (password !== confirm) {
      setError('Passwords do not match');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await setPassword(password);
      router.replace('/');
    } catch (err) {
      const { message, code } = apiErrorCode(err);
      if (code === 'step_up_required') {
        setError('Your verification expired — sign in with a code again to set a password.');
        router.replace('/login');
        return;
      }
      setError(message);
    } finally {
      setBusy(false);
    }
  }

  const valid = password.length >= MIN_LENGTH && password === confirm;

  return (
    <Screen title="Create a password" testID="set-password-screen">
      <View style={styles.container}>
        <FormField
          label="New password"
          placeholder="At least 8 characters"
          value={password}
          onChangeText={setPasswordValue}
          secureTextEntry
          required
          testID="set-password-new"
        />
        <FormField
          label="Confirm password"
          placeholder="Repeat the password"
          value={confirm}
          onChangeText={setConfirm}
          secureTextEntry
          required
          error={confirm.length > 0 && confirm !== password ? 'Passwords do not match' : undefined}
          testID="set-password-confirm"
        />
        <PrimaryButton
          title="Set password"
          onPress={onSubmit}
          loading={busy}
          disabled={busy || !valid}
          fullWidth
          testID="set-password-submit"
        />
      </View>
      <Snackbar
        message={error ?? ''}
        visible={!!error}
        onDismiss={() => setError(null)}
        testID="set-password-snackbar"
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  container: { gap: 16 },
});

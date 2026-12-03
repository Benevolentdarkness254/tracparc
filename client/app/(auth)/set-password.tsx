// Password setup and change (D10). The server decides which one this is: no
// stored hash means a FIRST password — allowed by the fresh `suv` claim the
// sign-in code put on the access token — and a stored hash means a CHANGE,
// which needs the current password. The screen asks the server which case it
// is instead of guessing, so a returning customer who already has a password
// is never dead-ended on "current password is required".
import React, { useEffect, useState } from 'react';
import { View, StyleSheet } from 'react-native';
import { useRouter } from 'expo-router';
import { Screen, FormField, PrimaryButton, Snackbar } from '../../src/components';
import { getMyCredentials, setPassword } from '../../src/lib/api/auth';
import { apiErrorCode } from '../../src/lib/api/client';

const MIN_LENGTH = 8;

export default function SetPassword() {
  const router = useRouter();
  const [password, setPasswordValue] = useState('');
  const [confirm, setConfirm] = useState('');
  const [current, setCurrent] = useState('');
  const [hasPassword, setHasPassword] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // The lookup only decides which fields to show; a failure here is not
  // fatal — the submit path reports the real problem if there is one.
  useEffect(() => {
    let active = true;
    getMyCredentials()
      .then((status) => {
        if (active) setHasPassword(status.password_set);
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, []);

  async function onSubmit() {
    if (password.length < MIN_LENGTH) {
      setError(`Password must be at least ${MIN_LENGTH} characters`);
      return;
    }
    if (password !== confirm) {
      setError('Passwords do not match');
      return;
    }
    if (hasPassword && !current) {
      setError('Enter your current password');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await setPassword(password, hasPassword ? current : undefined);
      router.replace('/');
    } catch (err) {
      const { message, code } = apiErrorCode(err);
      if (code === 'step_up_required') {
        setError('Your verification expired — sign in with a code again to set a password.');
        router.replace('/login');
        return;
      }
      if (code === 'current_password_required') {
        // The server has a hash and we did not know: switch to CHANGE mode.
        setHasPassword(true);
        setError('This account already has a password — enter your current password.');
        return;
      }
      if (code === 'wrong_password') {
        setError('That current password is not correct.');
        return;
      }
      setError(message);
    } finally {
      setBusy(false);
    }
  }

  const valid =
    password.length >= MIN_LENGTH &&
    password === confirm &&
    (!hasPassword || current.length > 0);

  return (
    <Screen
      title={hasPassword ? 'Change your password' : 'Create a password'}
      testID="set-password-screen"
    >
      <View style={styles.container}>
        {hasPassword ? (
          <FormField
            label="Current password"
            placeholder="The password you use now"
            value={current}
            onChangeText={setCurrent}
            secureTextEntry
            required
            testID="set-password-current"
          />
        ) : null}
        <FormField
          label={hasPassword ? 'New password' : 'New password'}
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
          title={hasPassword ? 'Change password' : 'Set password'}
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

// Everyday sign-in (D10): E.164 phone + password. One-time codes remain for
// first sign-in, password creation and the 30-day re-verification — reached via
// "Sign in with a code instead", which routes to the OTP flow as before.
//
// Layout is device-responsive: a single branded column on phones, a split
// hero/form panel on tablets and desktop. All testIDs are preserved.
import React, { useState } from 'react';
import { View, Text, StyleSheet, Pressable } from 'react-native';
import { Host, Text as ExpoText } from '@expo/ui';
import { useRouter } from 'expo-router';
import { Screen, FormField, PrimaryButton, Snackbar, ThemeToggle, BrandLogo } from '../../src/components';
import { useTheme } from '../../src/theme/ThemeProvider';
import { radius, spacing, type } from '../../src/theme/tokens';
import { useResponsive } from '../../src/theme/responsive';
import { login, requestOtp } from '../../src/lib/api/auth';
import { apiErrorCode, apiErrorMessage } from '../../src/lib/api/client';
import { normalizeKePhone } from '../../src/lib/phone';

export default function Login() {
  const router = useRouter();
  const { colors, isDark } = useTheme();
  const { isMobile, outerMargin, contentMaxWidth } = useResponsive();
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Accept both international (+254...) and local (07...) input. The server
  // stores phones in E.164, so normalise before sending or both login paths
  // fail with a confusing message.
  function normalizedPhone(): string | null {
    return normalizeKePhone(phone);
  }

  async function onSubmit() {
    const value = normalizedPhone();
    if (!value) {
      setError('Enter a valid Kenyan phone number (+2547... or 07...)');
      return;
    }
    if (password.length === 0) {
      setError('Enter your password');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await login(value, password);
      // The root auth gate redirects on authenticated status.
    } catch (err) {
      const { message, code } = apiErrorCode(err);
      if (code === 'password_not_set') {
        setError('No password yet — tap "Sign in with a code instead" to create one.');
      } else if (code === 'reverification_required') {
        // 30-day window lapsed: prove possession with a code, then the app
        // routes back here / refreshes the window.
        await requestOtp(value);
        router.push({ pathname: '/verify-otp', params: { phone: value } });
        return;
      } else if (code === 'account_locked') {
        setError('Too many failed attempts — try again in 15 minutes, or sign in with a code.');
      } else {
        setError(message);
      }
    } finally {
      setBusy(false);
    }
  }

  async function onOtpInstead() {
    const value = normalizedPhone();
    if (!value) {
      setError('Enter a valid Kenyan phone number (+2547... or 07...)');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await requestOtp(value);
      router.push({ pathname: '/verify-otp', params: { phone: value } });
    } catch (err) {
      setError(apiErrorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  const hero = (
    <Host
      colorScheme={isDark ? 'dark' : 'light'}
      style={[
        styles.hero,
        {
          backgroundColor: colors.primaryContainer,
          borderRadius: radius.lg,
          padding: isMobile ? spacing.lg : spacing.xl,
        },
      ]}
    >
      <View style={styles.mark}>
        <BrandLogo width={56} testID="login-logo" />
      </View>
      <Host matchContents colorScheme={isDark ? 'dark' : 'light'}>
        <ExpoText
          textStyle={{
            color: colors.onPrimaryContainer,
            fontFamily: type.headlineXl.fontFamily,
            fontSize: isMobile ? 28 : type.headlineXl.fontSize,
            fontWeight: '700',
            letterSpacing: type.headlineXl.letterSpacing,
          }}
        >
          TracPrac
        </ExpoText>
      </Host>
      <Host matchContents colorScheme={isDark ? 'dark' : 'light'}>
        <ExpoText
          textStyle={{
            color: colors.onPrimaryContainer,
            fontFamily: type.bodyLg.fontFamily,
            fontSize: type.bodyLg.fontSize,
            lineHeight: type.bodyLg.lineHeight,
          }}
        >
          Custody you can trust, even offline.
        </ExpoText>
      </Host>
      <View style={styles.featureRow}>
        {['Offline-first', 'Evidence-grade', 'All SACCOs'].map((feature) => (
          <View
            key={feature}
            style={[styles.feature, { borderColor: colors.outlineVariant, borderRadius: radius.full }]}
          >
            <Host matchContents colorScheme={isDark ? 'dark' : 'light'}>
              <ExpoText
                textStyle={{
                  color: colors.onPrimaryContainer,
                  fontFamily: type.labelSm.fontFamily,
                  fontSize: type.labelSm.fontSize,
                  fontWeight: '600',
                }}
              >
                {feature}
              </ExpoText>
            </Host>
          </View>
        ))}
      </View>
    </Host>
  );

  const form = (
    <View
      style={[
        styles.form,
        {
          backgroundColor: colors.card,
          borderColor: colors.outlineVariant,
          borderRadius: radius.lg,
          padding: isMobile ? 0 : spacing.lg,
        },
      ]}
    >
      {!isMobile ? (
        <Host matchContents colorScheme={isDark ? 'dark' : 'light'}>
          <ExpoText
            textStyle={{
              color: colors.onSurface,
              fontFamily: type.headlineMd.fontFamily,
              fontSize: type.headlineMd.fontSize,
              fontWeight: '600',
            }}
          >
            Welcome back
          </ExpoText>
        </Host>
      ) : null}
      <FormField
        label="Phone number"
        placeholder="+254700000001 or 0700000001"
        value={phone}
        onChangeText={setPhone}
        keyboardType="phone-pad"
        required
        error={error ?? undefined}
        testID="login-phone"
      />
      <FormField
        label="Password"
        placeholder="Your password"
        value={password}
        onChangeText={setPassword}
        secureTextEntry
        secureToggle
        required
        testID="login-password"
      />
      <PrimaryButton
        title="Sign in"
        onPress={onSubmit}
        loading={busy}
        disabled={busy || phone.trim().length === 0 || password.length === 0}
        fullWidth
        testID="login-submit"
      />
      <Pressable
        onPress={onOtpInstead}
        disabled={busy}
        testID="login-otp-instead"
        accessibilityRole="button"
        style={styles.otpLink}
      >
        <Text style={[type.labelMd, { color: colors.primary, fontWeight: '600' }]}>
          Sign in with a code instead
        </Text>
      </Pressable>
      {/* The public door (D18): a customer needs no invitation, so the way in
          must be visible on the sign-in screen, not buried behind a QR code
          only a SACCO counter can show. */}
      <Pressable
        onPress={() => router.push('/saccos')}
        disabled={busy}
        testID="login-create-account"
        accessibilityRole="button"
        style={styles.otpLink}
      >
        <Text style={[type.labelMd, { color: colors.primary, fontWeight: '600' }]}>
          New here? Create an account
        </Text>
      </Pressable>
      <View style={styles.themeRow}>
        <ThemeToggle />
      </View>
    </View>
  );

  return (
    <Screen title="Sign in" testID="login-screen">
      <View
        style={[
          styles.container,
          {
            maxWidth: contentMaxWidth,
            alignSelf: contentMaxWidth ? 'center' : undefined,
            width: '100%',
            paddingHorizontal: isMobile ? 0 : outerMargin,
          },
        ]}
      >
        {isMobile ? (
          <View>
            {hero}
            <View style={{ marginTop: spacing.lg }}>{form}</View>
          </View>
        ) : (
          <View style={[styles.split, { gap: spacing.xl }]}>
            <View style={styles.splitHero}>{hero}</View>
            <View style={styles.splitForm}>{form}</View>
          </View>
        )}
      </View>
      <Snackbar message={error ?? ''} visible={!!error} onDismiss={() => setError(null)} testID="login-snackbar" />
    </Screen>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  hero: { alignItems: 'flex-start' },
  mark: { width: 64, height: 64, alignItems: 'center', justifyContent: 'center', marginBottom: spacing.md },
  featureRow: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm, marginTop: spacing.lg },
  feature: { borderWidth: 1, paddingHorizontal: spacing.sm, paddingVertical: spacing.xs },
  form: {},
  themeRow: { marginTop: spacing.xl, alignItems: 'center' },
  otpLink: { alignSelf: 'center', paddingVertical: spacing.sm },
  split: { flexDirection: 'row', alignItems: 'flex-start' },
  splitHero: { flex: 1 },
  splitForm: { flex: 1 },
});

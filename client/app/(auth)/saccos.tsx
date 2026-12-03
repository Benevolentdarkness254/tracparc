// Choose a SACCO (D18): the public directory needs no session and exposes only
// the published profile. A SACCO that switched `public_signup` off is shown but
// cannot be chosen. A signed-in customer joins directly instead of signing up
// again.
import React, { useState } from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { useRouter } from 'expo-router';
import {
  Card,
  EmptyState,
  ErrorState,
  LoadingState,
  Screen,
  SecondaryButton,
  Snackbar,
} from '../../src/components';
import { useTheme } from '../../src/theme/ThemeProvider';
import { spacing, type } from '../../src/theme/tokens';
import { useResponsive } from '../../src/theme/responsive';
import { useAuthStore } from '../../src/lib/auth/authStore';
import { apiErrorMessage } from '../../src/lib/api/client';
import { useJoinSacco, usePublicSaccos } from '../../src/features/onboarding/useOnboarding';

export default function SaccosScreen() {
  const router = useRouter();
  const { colors } = useTheme();
  const { isMobile, outerMargin, contentMaxWidth } = useResponsive();
  const scope = useAuthStore((s) => s.identity?.scope);
  const signedInCustomer = scope === 'network';
  const { data, isLoading, isError, refetch } = usePublicSaccos();
  const join = useJoinSacco();
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const saccos = data ?? [];

  async function choose(saccoId: number, name: string, publicSignup: boolean) {
    if (!publicSignup) return;
    setError(null);
    // Already a member: the server answers created:false.
    if (signedInCustomer) {
      try {
        const result = await join.mutateAsync(saccoId);
        setNotice(
          result.created ? `You joined ${name}.` : `You already belong to ${name}.`,
        );
      } catch (err) {
        setError(apiErrorMessage(err));
      }
      return;
    }
    router.push(`/signup?sacco_id=${saccoId}`);
  }

  return (
    <Screen title="Choose a SACCO" onBack={signedInCustomer ? () => router.back() : undefined} testID="saccos-screen">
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
        <Text style={[type.headlineSm, { color: colors.onSurface }]}>
          {signedInCustomer ? 'Add a SACCO' : 'Send with a SACCO you trust'}
        </Text>
        <Text style={[type.bodyMd, { color: colors.onSurfaceVariant }]}>
          {signedInCustomer
            ? 'Pick another SACCO you deal with. Your account stays the same — one phone, one person, every SACCO you use.'
            : 'Pick the SACCO you are sending with. You will prove your phone number with a code — no invitation needed.'}
        </Text>

        {isLoading ? <LoadingState testID="saccos-loading" /> : null}
        {isError ? (
          <ErrorState
            message="The SACCO list could not be loaded."
            onRetry={() => void refetch()}
            testID="saccos-error"
          />
        ) : null}

        {!isLoading && !isError && saccos.length === 0 ? (
          <EmptyState
            title="No SACCOs yet"
            message="Nobody has published a page yet. Ask your SACCO for an invitation."
            testID="saccos-empty"
          />
        ) : null}

        {saccos.map((sacco) => {
          const disabled = !sacco.public_signup;
          return (
            <Card
              key={sacco.id}
              testID={`sacco-${sacco.slug}`}
              onPress={disabled ? undefined : () => void choose(sacco.id, sacco.name, sacco.public_signup)}
            >
              <View style={styles.row}>
                <View style={styles.rowText}>
                  <Text style={[type.headlineSm, { color: colors.onSurface }]}>{sacco.name}</Text>
                  {sacco.tagline ? (
                    <Text style={[type.bodySm, { color: colors.onSurfaceVariant }]}>{sacco.tagline}</Text>
                  ) : null}
                  {sacco.contact_phone ? (
                    <Text style={[type.bodySm, { color: colors.onSurfaceVariant }]}>
                      {sacco.contact_phone}
                    </Text>
                  ) : null}
                  {disabled ? (
                    <Text style={[type.labelSm, { color: colors.onSurfaceVariant }]}>
                      Not accepting new customers right now
                    </Text>
                  ) : null}
                </View>
              </View>
            </Card>
          );
        })}

        {!signedInCustomer ? (
          <View style={styles.footer}>
            <SecondaryButton
              title="I have an invitation"
              onPress={() => router.push('/staff-accept')}
              fullWidth
              testID="saccos-staff-link"
            />
            <Text style={[type.bodySm, { color: colors.onSurfaceVariant }]}>
              Already have an account? Sign in instead.
            </Text>
          </View>
        ) : null}
      </View>
      <Snackbar message={notice ?? ''} visible={!!notice} onDismiss={() => setNotice(null)} testID="saccos-snackbar" />
      <Snackbar message={error ?? ''} visible={!!error} onDismiss={() => setError(null)} testID="saccos-error-snackbar" />
    </Screen>
  );
}

const styles = StyleSheet.create({
  container: { gap: spacing.md, paddingBottom: spacing.xl },
  row: { flexDirection: 'row', alignItems: 'center' },
  rowText: { flex: 1, gap: 2 },
  footer: { marginTop: spacing.md, gap: spacing.sm },
});
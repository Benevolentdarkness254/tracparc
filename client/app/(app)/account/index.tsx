// Account — who you are, and the three things you can do from here.
//
// The session token carries only the id, the SACCO and the role, so the name
// and the phone come from the server (GET /v1/my/profile). When the profile
// cannot be reached the screen still works: the role and the account id are
// already in the session, and a missing name must never lock a user out of
// signing out.
import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import {
  Avatar,
  Card,
  DataRow,
  Screen,
  SecondaryButton,
} from '../../../src/components';
import { useTheme } from '../../../src/theme/ThemeProvider';
import { spacing, type } from '../../../src/theme/tokens';
import { useAuthStore } from '../../../src/lib/auth/authStore';
import { useProfile } from '../../../src/features/account/useProfile';
import { roleLabel } from '../../../src/lib/roleLabels';

export default function AccountScreen() {
  const router = useRouter();
  const { colors } = useTheme();
  const identity = useAuthStore((s) => s.identity);
  const clear = useAuthStore((s) => s.clear);
  const profile = useProfile();

  const role = identity?.role;
  const name = profile.data?.name;
  const phone = profile.data?.phone;

  return (
    <Screen title="Account" onBack={() => router.back()} testID="account-screen">
      <View style={styles.hero}>
        <Avatar
          name={name}
          phone={phone ?? identity?.userId}
          size={72}
          testID="account-avatar"
        />
        <Text testID="account-name" style={[type.headlineSm, { color: colors.onSurface }]}>
          {name ?? 'Your account'}
        </Text>
        <Text testID="account-role" style={[type.bodyMd, { color: colors.onSurfaceVariant }]}>
          {roleLabel(role)}
        </Text>
      </View>

      <Card style={styles.card}>
        <DataRow label="Name" value={name ?? '—'} testID="account-detail-name" />
        <DataRow label="Phone" value={phone ?? '—'} testID="account-detail-phone" />
        <DataRow label="Role" value={roleLabel(role)} testID="account-detail-role" />
        <DataRow label="SACCO" value={identity?.saccoId ?? '—'} testID="account-detail-sacco" />
        <DataRow label="Account ID" value={identity?.userId ?? '—'} testID="account-detail-id" />
      </Card>

      <View style={styles.actions}>
        <SecondaryButton
          title="Report an issue"
          onPress={() => router.push('/account/report')}
          fullWidth
          testID="account-report"
        />
        <Text style={[type.bodySm, { color: colors.onSurfaceVariant }]}>
          Tell us when the app misbehaves — a bug, a sync that will not finish, or data that looks
          wrong. The technical team reads every report.
        </Text>
        <SecondaryButton
          title="Sign out"
          onPress={() => void clear()}
          fullWidth
          testID="account-signout"
        />
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  hero: {
    alignItems: 'center',
    paddingVertical: spacing.lg,
    gap: spacing.xs,
  },
  card: {
    marginTop: spacing.sm,
  },
  actions: {
    marginTop: spacing.lg,
    gap: spacing.md,
    paddingBottom: spacing.xl,
  },
});

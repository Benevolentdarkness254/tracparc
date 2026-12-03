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
import { useMemberships } from '../../../src/features/account/useMemberships';
import { roleLabel } from '../../../src/lib/roleLabels';

const SCOPE_LABELS: Record<string, string> = {
  tenant: 'SACCO staff',
  network: 'Customer network',
  platform: 'TracPrac platform',
};

export default function AccountScreen() {
  const router = useRouter();
  const { colors } = useTheme();
  const identity = useAuthStore((s) => s.identity);
  const clear = useAuthStore((s) => s.clear);
  const profile = useProfile();
  const memberships = useMemberships();

  const role = identity?.role;
  const scope = identity?.scope;
  const name = profile.data?.name;
  const phone = profile.data?.phone;
  const list = memberships.data?.memberships ?? [];
  const saccoValue =
    scope === 'platform'
      ? 'All SACCOs'
      : scope === 'network'
        ? list.length === 1
          ? list[0]?.sacco_name ?? '—'
          : `${list.length} SACCOs`
        : identity?.saccoId ?? '—';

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
        <DataRow label="SACCO" value={saccoValue} testID="account-detail-sacco" />
        <DataRow label="Workspace" value={SCOPE_LABELS[scope ?? ''] ?? '—'} testID="account-detail-scope" />
        <DataRow label="Account ID" value={identity?.userId ?? '—'} testID="account-detail-id" />
      </Card>

      {/* Belonging is per SACCO (D17). A customer can deal with more than
          one, so the account names each relationship instead of pretending
          the token's SACCO is the only one. */}
      {scope === 'network' && list.length > 0 ? (
        <Card style={styles.card} testID="account-saccos">
          <Text style={[type.labelMd, { color: colors.onSurface }]}>Your SACCOs</Text>
          {list.map((m) => (
            <DataRow
              key={m.sacco_id}
              label={m.sacco_name}
              value={roleLabel(m.role)}
              testID={`account-sacco-${m.sacco_id}`}
            />
          ))}
        </Card>
      ) : null}
      {/* A customer joins further SACCOs themselves (D18): the door is here
          rather than only on the public directory, because an existing
          customer is the one most likely to start dealing with a second one. */}
      {scope === 'network' ? (
        <SecondaryButton
          title="Join another SACCO"
          onPress={() => router.push('/saccos')}
          fullWidth
          testID="account-join-sacco"
        />
      ) : null}
      {scope === 'platform' ? (
        <Text testID="account-platform-note" style={[type.bodySm, { color: colors.onSurfaceVariant }]}>
          You are TracPrac staff: you can work in every SACCO.
        </Text>
      ) : null}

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

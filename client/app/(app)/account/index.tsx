// Account — who you are, and what you can do from here. The name and phone are
// fetched; a missing profile must never lock a user out of signing out.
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
  // Staff hold exactly one membership; the memberships payload carries its name,
  // so nobody has to read an internal SACCO id.
  const saccoValue =
    scope === 'platform'
      ? 'All SACCOs'
      : scope === 'network'
        ? list.length === 1
          ? list[0]?.sacco_name ?? '—'
          : `${list.length} SACCOs`
        : list[0]?.sacco_name ??
          (identity?.saccoId && identity.saccoId !== '0' ? `SACCO ${identity.saccoId}` : '—');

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
      </Card>

      {/* Belonging is per SACCO (D17); a customer can deal with more than one. */}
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

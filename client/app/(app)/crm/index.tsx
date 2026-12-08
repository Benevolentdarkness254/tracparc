// CRM entry (ops only): phones are E.164 so the path segment is unambiguous;
// lookup is a server read, never an outbox write.
import React, { useState } from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { useRouter } from 'expo-router';
import { Screen, FormField, PrimaryButton, SecondaryButton, EmptyState } from '../../../src/components';
import { spacing } from '../../../src/theme/tokens';
import { useTheme } from '../../../src/theme/ThemeProvider';
import { useAuthStore } from '../../../src/lib/auth/authStore';
import { CRM_OPS_ROLE, isValidPhone } from '../../../src/features/crm/useCrm';

export default function CrmHomeScreen() {
  const router = useRouter();
  const role = useAuthStore((s) => s.identity?.role);
  const [phone, setPhone] = useState('');
  const { colors } = useTheme();

  if (role !== CRM_OPS_ROLE) {
    return (
      <Screen title="CRM" testID="crm-home">
        <EmptyState
          icon="lock-outline"
          title="Ops managers only"
          message="Customer lookup and tier configuration are available to ops managers."
          testID="crm-forbidden"
        />
      </Screen>
    );
  }

  const valid = isValidPhone(phone);
  return (
    <Screen title="CRM" testID="crm-home">
      <FormField
        label="Customer phone"
        value={phone}
        onChangeText={setPhone}
        keyboardType="phone-pad"
        placeholder="+254700000000"
        error={phone.length > 0 && !valid ? 'Enter a valid number (+254…).' : undefined}
        required
        testID="crm-phone-input"
      />
      <PrimaryButton
        title="Search customer"
        onPress={() => router.push(`/crm/customers/[phone]?phone=${encodeURIComponent(phone.trim())}`)}
        disabled={!valid}
        fullWidth
        testID="crm-search"
      />
      <View style={styles.section}>
        <SecondaryButton
          title="Tier configuration"
          onPress={() => router.push('/crm/tiers')}
          fullWidth
          testID="crm-tiers-link"
        />
      </View>
      <Text style={[styles.hint, { color: colors.onSurfaceVariant }]}>
        Enter a phone number to find a customer, or open tier configuration to set
        delivery size and fee tiers for a SACCO.
      </Text>
    </Screen>
  );
}

const styles = StyleSheet.create({
  section: { marginTop: spacing.lg },
  hint: { marginTop: spacing.md, marginBottom: spacing.xl },
});

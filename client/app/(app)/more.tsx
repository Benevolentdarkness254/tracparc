// Overflow destinations for the phone tab bar. Roles with more than five
// destinations keep four tabs visible and move the rest here.
import React from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useRouter } from 'expo-router';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { EmptyState, Screen } from '../../src/components';
import { mobileNavSplit, type AppRole } from '../../src/components/Navigation';
import { useTheme } from '../../src/theme/ThemeProvider';
import { spacing, type } from '../../src/theme/tokens';
import { useAuthStore } from '../../src/lib/auth/authStore';

export default function MoreScreen() {
  const router = useRouter();
  const { colors } = useTheme();
  const role = (useAuthStore((s) => s.identity?.role) ?? 'customer') as AppRole;
  const { overflow } = mobileNavSplit(role);

  return (
    <Screen title="More" testID="more-screen">
      {overflow.length === 0 ? (
        <EmptyState
          title="Nothing else"
          message="Every destination for your role is already in the bar."
          testID="more-empty"
        />
      ) : (
        <View style={styles.list}>
          {overflow.map((item) => (
            <TouchableOpacity
              key={item.key}
              testID={`more-${item.key}`}
              accessibilityRole="button"
              accessibilityLabel={item.label}
              onPress={() => router.push(item.route as never)}
              style={[
                styles.row,
                { backgroundColor: colors.card, borderColor: colors.outlineVariant },
              ]}
            >
              <View style={[styles.icon, { backgroundColor: colors.secondaryContainer }]}>
                <MaterialCommunityIcons
                  name={item.icon as never}
                  size={22}
                  color={colors.onSecondaryContainer}
                />
              </View>
              <Text style={[type.labelMd, styles.label, { color: colors.onSurface }]}>
                {item.label}
              </Text>
              <MaterialCommunityIcons
                name="chevron-right"
                size={22}
                color={colors.onSurfaceVariant}
              />
            </TouchableOpacity>
          ))}
        </View>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  list: { gap: spacing.sm },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    minHeight: 56,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    borderWidth: 1,
    borderRadius: 12,
  },
  icon: {
    width: 36,
    height: 36,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  label: { flex: 1 },
});

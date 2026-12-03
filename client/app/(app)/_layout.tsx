// Authenticated app shell: role-aware navigation (bottom tabs on phones, left
// rail on tablets/desktop — width-driven, not platform-driven) plus the global
// offline banner, around every (app) screen.
import React from 'react';
import { View, StyleSheet } from 'react-native';
import { Slot } from 'expo-router';
import { useTheme } from '../../src/theme/ThemeProvider';
import { useAuthStore } from '../../src/lib/auth/authStore';
import {
  AppNavigation,
  type AppRole,
} from '../../src/components/Navigation';
import { OfflineBanner } from '../../src/components/Feedback';
import { useSyncStore } from '../../src/lib/sync/syncService';
import { useOutbox } from '../../src/features/outbox/useOutbox';
import { useResponsive } from '../../src/theme/responsive';

export default function AppLayout() {
  const { colors } = useTheme();
  const role = (useAuthStore((s) => s.identity?.role) ?? 'customer') as AppRole;
  const online = useSyncStore((s) => s.online);
  const { pending } = useOutbox();
  const { isMobile, contentMaxWidth } = useResponsive();

  return (
    <View
      testID="app-shell"
      style={[
        styles.root,
        isMobile ? styles.column : styles.row,
        { backgroundColor: colors.background },
      ]}
    >
      {!isMobile ? <AppNavigation role={role} testID="nav-rail" /> : null}
      <View style={styles.content}>
        <OfflineBanner
          visible={!online || pending > 0}
          testID="offline-banner"
          text={!online ? 'Offline — queue saved on this device' : `Queue — ${pending} event(s) saved, syncing when back online`}
        />
        <View style={[styles.slot, contentMaxWidth ? { maxWidth: contentMaxWidth } : undefined]}>
          <Slot />
        </View>
      </View>
      {isMobile ? <AppNavigation role={role} testID="nav-tabs" /> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  row: { flexDirection: 'row' },
  column: { flexDirection: 'column' },
  content: { flex: 1 },
  slot: { flex: 1, width: '100%' },
});

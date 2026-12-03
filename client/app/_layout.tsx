import React, { useEffect, useState } from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { Redirect, Stack, usePathname } from 'expo-router';
import { QueryClientProvider } from '@tanstack/react-query';
import { queryClient } from '../src/lib/queryClient';
import { ThemeProvider, useTheme } from '../src/theme/ThemeProvider';
import { BrandProvider } from '../src/theme/BrandProvider';
import { BrandLogo } from '../src/components';
import { bootstrapSession } from '../src/lib/api/client';
import { useAuthStore } from '../src/lib/auth/authStore';
import { startSync } from '../src/lib/sync/syncService';

// Routes reachable without a session: the two sign-in steps, the PUBLIC
// tracking page (no identity, stripped projection — see api.md §3), and the
// onboarding doors (D18/D19): the SACCO directory, customer signup and staff
// invitation acceptance.
const PUBLIC_PATHS = [
  '/login',
  '/verify-otp',
  '/set-password',
  '/track',
  '/saccos',
  '/signup',
  '/signup-verify',
  '/staff-accept',
];
// The subset a signed-in session is redirected away from. The onboarding doors
// are deliberately NOT here: belonging can grow while signed in (D17, D18).
const SIGNIN_PATHS = ['/login', '/verify-otp'];
function isPublic(pathname: string): boolean {
  return PUBLIC_PATHS.some((p) => pathname === p || pathname.startsWith(`${p}/`));
}

// Spend the stored refresh token once on boot, then route. The access token is
// memory-only, so without this a cold start would always look signed out.
function AuthGate({ children }: { children: React.ReactNode }) {
  const status = useAuthStore((s) => s.status);
  const pathname = usePathname();
  const [ready, setReady] = useState(false);

  useEffect(() => {
    let alive = true;
    void bootstrapSession().finally(() => {
      if (alive) setReady(true);
    });
    return () => {
      alive = false;
    };
  }, []);

  useEffect(() => {
    if (ready && status === 'authenticated') startSync();
  }, [ready, status]);

  if (!ready) {
    return (
      <View testID="boot-splash" style={styles.splash}>
        <BrandLogo width={180} />
        <ActivityIndicator style={styles.splashSpinner} />
      </View>
    );
  }
  if (!isPublic(pathname) && status !== 'authenticated') {
    return <Redirect href="/login" />;
  }
  // A signed-in visitor gains nothing from the sign-in screens; send them to
  // the app. The onboarding doors stay reachable on purpose — a signed-in
  // customer may still join another SACCO, and staff may follow an invitation.
  if (SIGNIN_PATHS.includes(pathname) && status === 'authenticated') {
    return <Redirect href="/" />;
  }
  return <>{children}</>;
}

// Lives inside ThemeProvider so the status bar and navigation surfaces follow
// the resolved light/dark theme.
function AppNavigation() {
  const { isDark, colors } = useTheme();
  return (
    <>
      <StatusBar style={isDark ? 'light' : 'dark'} />
      <Stack
        screenOptions={{
          headerShown: false,
          contentStyle: { backgroundColor: colors.background },
        }}
      />
    </>
  );
}

export default function RootLayout() {
  return (
    <QueryClientProvider client={queryClient}>
      <BrandProvider>
        <ThemeProvider>
          <AuthGate>
            <AppNavigation />
          </AuthGate>
        </ThemeProvider>
      </BrandProvider>
    </QueryClientProvider>
  );
}

const styles = StyleSheet.create({
  splash: { flex: 1, justifyContent: 'center', alignItems: 'center' },
  splashSpinner: { marginTop: 24 },
});

import React, { useEffect, useState } from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { Redirect, Stack, usePathname } from 'expo-router';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { ThemeProvider, useTheme } from '../src/theme/ThemeProvider';
import { BrandProvider } from '../src/theme/BrandProvider';
import { BrandLogo } from '../src/components';
import { bootstrapSession } from '../src/lib/api/client';
import { useAuthStore } from '../src/lib/auth/authStore';
import { startSync } from '../src/lib/sync/syncService';

const queryClient = new QueryClient({
  defaultOptions: { queries: { retry: 1, staleTime: 30_000 } },
});

// Routes reachable without a session: the two sign-in steps and the PUBLIC
// tracking page (no identity, stripped projection — see api.md §3).
const PUBLIC_PATHS = ['/login', '/verify-otp', '/track'];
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
  if ((pathname === '/login' || pathname === '/verify-otp') && status === 'authenticated') {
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

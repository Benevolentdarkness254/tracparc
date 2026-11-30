// AccountAvatar — the avatar wired to the session.
//
// It reads the session (the token carries the id, the SACCO and the role) and
// the profile (the name and the phone), and opens the account screen: who you
// are, signing out, and reporting a technical issue. It is rendered on every
// screen that has an app bar, so the account is one tap away everywhere
// instead of only on the home screen.
import React from 'react';
import { useRouter } from 'expo-router';
import { Avatar } from '../../components/Avatar';
import { useAuthStore } from '../../lib/auth/authStore';
import { useProfile } from './useProfile';

export function AccountAvatar({
  size = 36,
  testID = 'account-avatar',
}: {
  size?: number;
  testID?: string;
}) {
  const router = useRouter();
  const identity = useAuthStore((s) => s.identity);
  // No session → no profile request (the sign-in screens have no avatar).
  const profile = useProfile(Boolean(identity));

  if (!identity) return null;

  return (
    <Avatar
      name={profile.data?.name}
      phone={profile.data?.phone}
      size={size}
      testID={testID}
      onPress={() => router.push('/account')}
    />
  );
}

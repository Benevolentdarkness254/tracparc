// Session-wired avatar: opens the account screen (sign out, report an issue).
import React from 'react';
import { useRouter } from 'expo-router';
import { Avatar } from '../../components/Avatar';
import { useAuthStore } from '../../lib/auth/authStore';
import { useProfile } from './useProfile';

export function AccountAvatar({
  size = 36,
  testID = 'account-avatar',
  actionable = true,
}: {
  size?: number;
  testID?: string;
  actionable?: boolean;
}) {
  const router = useRouter();
  const identity = useAuthStore((s) => s.identity);
  const profile = useProfile(Boolean(identity));

  if (!identity) return null;

  return (
    <Avatar
      name={profile.data?.name}
      phone={profile.data?.phone}
      size={size}
      testID={testID}
      onPress={actionable ? () => router.push('/account') : undefined}
    />
  );
}

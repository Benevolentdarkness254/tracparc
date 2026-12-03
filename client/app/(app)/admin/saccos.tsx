// SACCO onboarding (D21) — a platform act: the SACCO's public identity and its
// first manager's invitation are created together, or neither.
import React, { useState } from 'react';
import { View, Text, StyleSheet } from 'react-native';
import {
  Card,
  DataRow,
  EmptyState,
  ErrorState,
  FormField,
  LoadingState,
  PrimaryButton,
  Screen,
  SecondaryButton,
  SelectField,
  Snackbar,
} from '../../../src/components';
import { useTheme } from '../../../src/theme/ThemeProvider';
import { spacing, type } from '../../../src/theme/tokens';
import { useRouter } from 'expo-router';
import { apiErrorMessage } from '../../../src/lib/api/client';
import { normalizeKePhone } from '../../../src/lib/phone';
import { useAuthStore } from '../../../src/lib/auth/authStore';
import { useOnboardSacco } from '../../../src/features/onboarding/useOnboarding';
import { useSwitchWorkspace, useWorkspaceSaccos } from '../../../src/features/workspace/useWorkspace';

export default function SaccoOnboardingScreen() {
  const { colors } = useTheme();
  const router = useRouter();

  const directory = useWorkspaceSaccos();
  const onboard = useOnboardSacco();
  // The working tenant (D22): "Open registry" moves the session into that SACCO.
  const switcher = useSwitchWorkspace();
  const workingSaccoId = useAuthStore((s) => s.identity?.saccoId);

  const [name, setName] = useState('');
  const [slug, setSlug] = useState('');
  const [tagline, setTagline] = useState('');
  const [contact, setContact] = useState('');
  const [publicSignup, setPublicSignup] = useState<string | null>('yes');
  const [adminName, setAdminName] = useState('');
  const [adminPhone, setAdminPhone] = useState('');
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [invitation, setInvitation] = useState<{
    accept_path: string;
    phone: string;
    name: string;
    expires_at: string;
  } | null>(null);

  async function onSubmit() {
    const saccoName = name.trim();
    if (saccoName.length === 0) {
      setError('The SACCO name is required.');
      return;
    }
    const managerName = adminName.trim();
    if (managerName.length === 0) {
      setError('The first manager’s name is required.');
      return;
    }
    const phone = normalizeKePhone(adminPhone);
    if (!phone) {
      setError('Enter a valid Kenyan phone number (+2547... or 07...).');
      return;
    }
    const saccoContact = contact.trim();
    if (saccoContact.length > 0 && !normalizeKePhone(saccoContact)) {
      setError('The SACCO contact phone must be a Kenyan number (+2547... or 07...).');
      return;
    }

    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const created = await onboard.mutateAsync({
        name: saccoName,
        ...(slug.trim() ? { slug: slug.trim() } : {}),
        tagline: tagline.trim(),
        contact_phone: saccoContact ? (normalizeKePhone(saccoContact) ?? saccoContact) : '',
        public_signup: publicSignup !== 'no',
        admin_name: managerName,
        admin_phone: phone,
      });
      setInvitation(created.invitation);
      setNotice(`${created.sacco.name} is on the platform. Send the invitation now — it is shown only once.`);
      setName('');
      setSlug('');
      setTagline('');
      setContact('');
      setAdminName('');
      setAdminPhone('');
    } catch (err) {
      setError(apiErrorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  const rows = directory.data ?? [];

  return (
    <Screen title="SACCOs" testID="sacco-onboarding-screen">
      <View style={styles.container}>
        <Text style={[type.bodySm, { color: colors.onSurfaceVariant }]}>
          Every cooperative on the platform, and the form that introduces a new one.
        </Text>

        {directory.isLoading ? <LoadingState testID="sacco-directory-loading" /> : null}
        {directory.isError ? (
          <ErrorState
            message="The SACCO list could not be loaded."
            onRetry={() => void directory.refetch()}
            testID="sacco-directory-error"
          />
        ) : null}
        {!directory.isLoading && !directory.isError && rows.length === 0 ? (
          <EmptyState
            title="No SACCOs yet"
            message="Onboard the first cooperative with the form below."
            testID="sacco-directory-empty"
          />
        ) : null}
        {rows.map((s) => (
          <Card key={s.id} testID={`sacco-row-${s.id}`}>
            <Text style={[type.headlineSm, { color: colors.onSurface }]}>{s.name}</Text>
            <DataRow label="Address" value={`/s/${s.slug}`} testID={`sacco-slug-${s.id}`} />
            <DataRow
              label="Staff"
              value={s.staff_count === 0 ? 'Nobody yet' : `${s.staff_count}`}
              testID={`sacco-staff-${s.id}`}
            />
            <DataRow
              label="Public signup"
              value={s.public_signup ? 'Open' : 'Closed'}
              testID={`sacco-public-${s.id}`}
            />
            {s.tagline ? (
              <Text style={[type.bodySm, { color: colors.onSurfaceVariant }]}>{s.tagline}</Text>
            ) : null}
            {workingSaccoId === String(s.id) ? (
              <Text
                testID={`sacco-current-${s.id}`}
                style={[type.labelSm, { color: colors.primary }]}
              >
                You are working here
              </Text>
            ) : null}
            <SecondaryButton
              title="Open registry"
              onPress={() => {
                setNotice(null);
                setError(null);
                switcher.mutate(s.id, {
                  onSuccess: () => router.push('/registry'),
                  onError: (err) => setError(apiErrorMessage(err)),
                });
              }}
              disabled={switcher.isPending}
              fullWidth
              testID={`sacco-open-registry-${s.id}`}
            />
          </Card>
        ))}

        <Text style={[type.headlineSm, { color: colors.onSurface }]}>Onboard a SACCO</Text>
        <Card testID="sacco-onboard-card">
          <FormField
            label="SACCO name"
            placeholder="Umoja Shuttle"
            value={name}
            onChangeText={setName}
            required
            testID="sacco-onboard-name"
          />
          <FormField
            label="Address slug"
            placeholder="umoja-shuttle (derived from the name if left empty)"
            value={slug}
            onChangeText={setSlug}
            autoCapitalize="none"
            testID="sacco-onboard-slug"
          />
          <FormField
            label="Tagline"
            placeholder="Nairobi to Kisumu, parcel by parcel."
            value={tagline}
            onChangeText={setTagline}
            testID="sacco-onboard-tagline"
          />
          <FormField
            label="Contact phone"
            placeholder="+254700000001"
            value={contact}
            onChangeText={setContact}
            keyboardType="phone-pad"
            testID="sacco-onboard-contact"
          />
          <SelectField
            label="Accepting new customers"
            value={publicSignup}
            options={[
              { value: 'yes', label: 'Yes — anyone can join' },
              { value: 'no', label: 'No — closed for now' },
            ]}
            onSelect={(v) => setPublicSignup(v)}
            testID="sacco-onboard-public"
          />

          <Text style={[type.labelMd, { color: colors.onSurface }]}>First operations manager</Text>
          <Text style={[type.bodySm, { color: colors.onSurfaceVariant }]}>
            They accept the invitation, set their password, and run the SACCO. Routes, depots and
            rates are configured by them afterwards.
          </Text>
          <FormField
            label="Name"
            placeholder="Amina Wanjiru"
            value={adminName}
            onChangeText={setAdminName}
            autoCapitalize="words"
            testID="sacco-onboard-admin-name"
          />
          <FormField
            label="Phone number"
            placeholder="+254700000001 or 0700000001"
            value={adminPhone}
            onChangeText={setAdminPhone}
            keyboardType="phone-pad"
            testID="sacco-onboard-admin-phone"
          />

          <PrimaryButton
            title="Onboard SACCO"
            onPress={onSubmit}
            loading={busy}
            disabled={busy}
            fullWidth
            testID="sacco-onboard-submit"
          />
        </Card>

        {/* Shown ONCE: only the hash is stored; a new invitation is needed after leaving. */}
        {invitation ? (
          <Card testID="sacco-onboard-invitation">
            <Text style={[type.labelMd, { color: colors.onSurface }]}>Invitation for the first manager</Text>
            <DataRow label="Name" value={invitation.name} testID="sacco-invitation-name" />
            <DataRow label="Phone" value={invitation.phone} testID="sacco-invitation-phone" />
            <View style={styles.tokenBox}>
              <Text style={[type.labelSm, { color: colors.onSurfaceVariant }]}>
                Send this link now — it will not be shown again
              </Text>
              <Text selectable style={[type.bodySm, { color: colors.onSurface }]}>
                {invitation.accept_path}
              </Text>
            </View>
          </Card>
        ) : null}

        <SecondaryButton
          title="Back"
          onPress={() => undefined}
          fullWidth
          testID="sacco-onboard-back"
        />
      </View>
      <Snackbar
        message={notice ?? ''}
        visible={!!notice}
        onDismiss={() => setNotice(null)}
        testID="sacco-onboarding-snackbar"
      />
      <Snackbar
        message={error ?? ''}
        visible={!!error}
        onDismiss={() => setError(null)}
        testID="sacco-onboarding-error"
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  container: { gap: spacing.md, paddingBottom: spacing.xl },
  tokenBox: {
    marginTop: spacing.md,
    padding: spacing.md,
    borderRadius: 8,
    gap: spacing.xs,
  },
});

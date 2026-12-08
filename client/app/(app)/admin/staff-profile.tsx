// The SACCO's public face: the profile customers see and the counter link that
// puts it in their hands. Invitations live on the Staff screen — this is the
// branding job, not the hiring one.
import React, { useMemo, useState } from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import {
  Card,
  DataRow,
  ErrorState,
  FormField,
  LoadingState,
  PrimaryButton,
  Screen,
  SelectField,
  Snackbar,
  type SelectOption,
} from '../../../src/components';
import { useTheme } from '../../../src/theme/ThemeProvider';
import { spacing, type } from '../../../src/theme/tokens';
import { useAuthStore } from '../../../src/lib/auth/authStore';
import { getPlatformSaccos } from '../../../src/lib/api/auth';
import { apiErrorMessage } from '../../../src/lib/api/client';
import { normalizeKePhone } from '../../../src/lib/phone';
import {
  useOnboardingLink,
  usePutSaccoProfile,
  useSaccoProfile,
} from '../../../src/features/onboarding/useOnboarding';

export default function StaffProfileScreen() {
  const { colors } = useTheme();
  const router = useRouter();
  const params = useLocalSearchParams<{ sacco_id?: string }>();
  const identity = useAuthStore((s) => s.identity);
  const scope = identity?.scope ?? 'tenant';
  const isPlatform = scope === 'platform';

  const [chosen, setChosen] = useState<string | null>(params.sacco_id ?? null);
  const saccoId = chosen ? Number(chosen) : undefined;
  const [platformSaccos, setPlatformSaccos] = useState<{ id: number; name: string }[]>([]);
  const [pickerError, setPickerError] = useState<string | null>(null);

  React.useEffect(() => {
    if (!isPlatform) return;
    let alive = true;
    void getPlatformSaccos()
      .then((rows) => {
        if (!alive) return;
        setPlatformSaccos(rows.map((r) => ({ id: r.id, name: r.name })));
      })
      .catch((err) => {
        if (alive) setPickerError(apiErrorMessage(err));
      });
    return () => {
      alive = false;
    };
  }, [isPlatform]);

  const profile = useSaccoProfile(saccoId);
  const link = useOnboardingLink(saccoId);
  const putProfile = usePutSaccoProfile();

  const [name, setName] = useState<string | null>(null);
  const [tagline, setTagline] = useState<string | null>(null);
  const [contact, setContact] = useState<string | null>(null);
  const [pub, setPub] = useState<boolean | null>(null);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Seed once per target; a refetch must not overwrite an edit.
  const target = saccoId ? String(saccoId) : 'own';
  const seededFor = React.useRef<string | null>(null);
  React.useEffect(() => {
    const row = profile.data;
    if (!row || seededFor.current === target) return;
    seededFor.current = target;
    setName(row.name);
    setTagline(row.tagline);
    setContact(row.contact_phone);
    setPub(row.public_signup);
  }, [profile.data, target]);

  const saccoOptions: SelectOption[] = useMemo(
    () => platformSaccos.map((s) => ({ value: String(s.id), label: s.name })),
    [platformSaccos],
  );

  async function onSaveProfile() {
    if (!name || name.trim().length === 0) {
      setError('The SACCO name is required');
      return;
    }
    if (contact && contact.trim().length > 0 && !normalizeKePhone(contact)) {
      setError('Contact phone must be a Kenyan number (+254...)');
      return;
    }
    setSaving(true);
    setError(null);
    try {
      await putProfile.mutateAsync({
        name: name.trim(),
        tagline: tagline ?? '',
        contact_phone: contact ?? '',
        public_signup: pub ?? true,
        ...(saccoId ? { sacco_id: saccoId } : {}),
      });
      setNotice('Public profile saved.');
    } catch (err) {
      setError(apiErrorMessage(err));
    } finally {
      setSaving(false);
    }
  }

  return (
    <Screen title="Public profile" onBack={() => router.back()} testID="staff-profile-screen">
      <View style={styles.container}>
        {isPlatform ? (
          <SelectField
            label="SACCO"
            value={chosen}
            options={saccoOptions}
            onSelect={setChosen}
            placeholder={pickerError ?? 'All SACCOs (token default)'}
            testID="staff-profile-sacco"
          />
        ) : null}

        {profile.isLoading ? <LoadingState testID="staff-profile-loading" /> : null}
        {profile.isError ? (
          <ErrorState
            message="The SACCO profile could not be loaded."
            onRetry={() => void profile.refetch()}
            testID="staff-profile-error"
          />
        ) : null}
        {profile.data ? (
          <Card testID="staff-profile-card">
            <Text style={[type.bodySm, { color: colors.onSurfaceVariant }]}>
              Address: /s/{profile.data.slug} (fixed — it is printed on QR codes)
            </Text>
            <FormField
              label="SACCO name"
              value={name ?? ''}
              onChangeText={setName}
              required
              testID="staff-profile-name"
            />
            <FormField
              label="Tagline"
              placeholder="Nairobi to Kisumu, parcel by parcel."
              value={tagline ?? ''}
              onChangeText={setTagline}
              testID="staff-profile-tagline"
            />
            <FormField
              label="Contact phone"
              placeholder="+254700000001"
              value={contact ?? ''}
              onChangeText={setContact}
              keyboardType="phone-pad"
              testID="staff-profile-contact"
            />
            <SelectField
              label="Accepting new customers"
              value={pub === false ? 'no' : 'yes'}
              options={[
                { value: 'yes', label: 'Yes — anyone can join' },
                { value: 'no', label: 'No — closed for now' },
              ]}
              onSelect={(v) => setPub(v === 'yes')}
              testID="staff-profile-public"
            />
            <PrimaryButton
              title="Save profile"
              onPress={onSaveProfile}
              loading={saving}
              disabled={saving}
              fullWidth
              testID="staff-profile-save"
            />
          </Card>
        ) : null}

        {link.data ? (
          <Card testID="staff-link-card">
            <Text style={[type.labelMd, { color: colors.onSurface }]}>Counter link</Text>
            <DataRow label="Path" value={link.data.path} testID="staff-link-path" />
            <DataRow
              label="Public signup"
              value={link.data.public_signup ? 'Open' : 'Closed'}
              testID="staff-link-open"
            />
            <Text style={[type.bodySm, { color: colors.onSurfaceVariant }]}>
              Show the QR code for this path at the counter. A customer scans it, proves their phone
              and joins — no staff action needed.
            </Text>
          </Card>
        ) : null}
      </View>
      <Snackbar message={notice ?? ''} visible={!!notice} onDismiss={() => setNotice(null)} testID="staff-profile-snackbar" />
      <Snackbar message={error ?? ''} visible={!!error} onDismiss={() => setError(null)} testID="staff-profile-error-toast" />
    </Screen>
  );
}

const styles = StyleSheet.create({
  container: { gap: spacing.md, paddingBottom: spacing.xl },
});

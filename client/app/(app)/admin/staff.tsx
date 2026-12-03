// Staff onboarding workspace (D19) — the ops manager's and tech admin's page.
//
// Three things live here because they are one job: who this SACCO is in public
// (the profile a customer sees), the counter link/QR that starts customer
// signup, and the staff invitations that are the ONLY way a SACCO role is
// granted. A depot handler, crew member or observer must never reach it; the
// server refuses them, and the nav item is hidden for the same reason.
//
// A tech admin sees a SACCO picker because their authority spans tenants; an
// ops manager's target is always their own SACCO, so no picker is shown.
import React, { useMemo, useState } from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { useRouter } from 'expo-router';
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
  type SelectOption,
} from '../../../src/components';
import { useTheme } from '../../../src/theme/ThemeProvider';
import { spacing, type } from '../../../src/theme/tokens';
import { useAuthStore } from '../../../src/lib/auth/authStore';
import { getPlatformSaccos } from '../../../src/lib/api/auth';
import { apiErrorMessage } from '../../../src/lib/api/client';
import { normalizeKePhone } from '../../../src/lib/phone';
import { roleLabel } from '../../../src/lib/roleLabels';
import {
  useCreateInvitation,
  useOnboardingLink,
  usePutSaccoProfile,
  useRevokeInvitation,
  useRetireStaff,
  useSaccoProfile,
  useStaffInvitations,
} from '../../../src/features/onboarding/useOnboarding';

const INVITEABLE: Record<string, string[]> = {
  // The ladder (D19): an ops manager grants the roles BELOW them; TracPrac's
  // tech admin may also grant parcel_ops_manager, in any SACCO.
  platform: ['depot_handler', 'vehicle_crew', 'observer', 'parcel_ops_manager'],
  tenant: ['depot_handler', 'vehicle_crew', 'observer'],
};

const STATUS_LABELS: Record<string, string> = {
  pending: 'Pending',
  accepted: 'Accepted',
  revoked: 'Revoked',
  expired: 'Expired',
};

export default function StaffOnboardingScreen() {
  const { colors } = useTheme();
  const router = useRouter();
  const identity = useAuthStore((s) => s.identity);
  const scope = identity?.scope ?? 'tenant';
  const isPlatform = scope === 'platform';

  // A platform session names the SACCO it is working in; a tenant session's
  // target is fixed by its token.
  const [saccoId, setSaccoId] = useState<number | undefined>(undefined);
  const [platformSaccos, setPlatformSaccos] = useState<{ id: number; name: string }[]>([]);
  const [pickerError, setPickerError] = useState<string | null>(null);

  // The platform list is read once, lazily: only the tech admin needs it.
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
  const invitations = useStaffInvitations(saccoId);

  const [name, setName] = useState<string | null>(null);
  const [tagline, setTagline] = useState<string | null>(null);
  const [contact, setContact] = useState<string | null>(null);
  const [pub, setPub] = useState<boolean | null>(null);
  const [savingProfile, setSavingProfile] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  // The form is seeded from the server ONCE per target; after that the user's
  // typing is the source of truth (a refetch must not overwrite an edit).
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

  const [inviteName, setInviteName] = useState('');
  const [invitePhone, setInvitePhone] = useState('');
  const [inviteRole, setInviteRole] = useState<string | null>(null);
  const [token, setToken] = useState<string | null>(null);
  const [inviting, setInviting] = useState(false);

  const createInvite = useCreateInvitation();
  const revokeInvite = useRevokeInvitation();
  const retire = useRetireStaff();
  const putProfile = usePutSaccoProfile();

  const roleOptions: SelectOption[] = useMemo(
    () =>
      (INVITEABLE[scope] ?? INVITEABLE.tenant ?? []).map((r) => ({
        value: r,
        label: roleLabel(r),
      })),
    [scope],
  );
  const saccoOptions: SelectOption[] = platformSaccos.map((s) => ({
    value: String(s.id),
    label: s.name,
  }));

  const rows = invitations.data ?? [];
  const pending = rows.filter((r) => r.status === 'pending');

  async function onSaveProfile() {
    if (!name || name.trim().length === 0) {
      setError('The SACCO name is required');
      return;
    }
    if (contact && contact.trim().length > 0 && !normalizeKePhone(contact)) {
      setError('Contact phone must be a Kenyan number (+254...)');
      return;
    }
    setSavingProfile(true);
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
      setSavingProfile(false);
    }
  }

  async function onInvite() {
    const phone = normalizeKePhone(invitePhone);
    if (inviteName.trim().length === 0) {
      setError('Enter the person’s name');
      return;
    }
    if (!phone) {
      setError('Enter a valid Kenyan phone number (+2547... or 07...)');
      return;
    }
    if (!inviteRole) {
      setError('Choose the role to grant');
      return;
    }
    setInviting(true);
    setError(null);
    try {
      const created = await createInvite.mutateAsync({
        phone,
        name: inviteName.trim(),
        role: inviteRole,
        ...(saccoId ? { sacco_id: saccoId } : {}),
      });
      setToken(created.token);
      setInviteName('');
      setInvitePhone('');
      setInviteRole(null);
      setNotice('Invitation created — send the link now, it is shown only once.');
    } catch (err) {
      setError(apiErrorMessage(err));
    } finally {
      setInviting(false);
    }
  }

  return (
    <Screen title="Staff onboarding" testID="staff-onboarding-screen">
      <View style={styles.container}>
        {isPlatform ? (
          <SelectField
            label="SACCO"
            value={saccoId ? String(saccoId) : null}
            options={saccoOptions}
            onSelect={(v) => setSaccoId(Number(v))}
            placeholder={pickerError ?? 'All SACCOs (token default)'}
            testID="staff-onboarding-sacco"
          />
        ) : null}

        {/* ---------- public profile ---------- */}
        <Text style={[type.headlineSm, { color: colors.onSurface }]}>Public profile</Text>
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
              error={error ?? undefined}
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
              loading={savingProfile}
              disabled={savingProfile}
              fullWidth
              testID="staff-profile-save"
            />
          </Card>
        ) : null}

        {/* ---------- counter link ---------- */}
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

        {/* ---------- invitations ---------- */}
        <Text style={[type.headlineSm, { color: colors.onSurface }]}>Staff invitations</Text>
        <Card testID="staff-invite-card">
          <FormField
            label="Name"
            placeholder="Joseph Kimani"
            value={inviteName}
            onChangeText={setInviteName}
            autoCapitalize="words"
            testID="staff-invite-name"
          />
          <FormField
            label="Phone number"
            placeholder="+254700000002 or 0700000002"
            value={invitePhone}
            onChangeText={setInvitePhone}
            keyboardType="phone-pad"
            testID="staff-invite-phone"
          />
          <SelectField
            label="Role"
            value={inviteRole}
            options={roleOptions}
            onSelect={setInviteRole}
            placeholder="Choose a role…"
            testID="staff-invite-role"
          />
          <PrimaryButton
            title="Create invitation"
            onPress={onInvite}
            loading={inviting}
            disabled={inviting}
            fullWidth
            testID="staff-invite-submit"
          />
          {/* The token is shown ONCE: only its hash is stored, so leaving this
              screen without copying it means issuing a new invitation. */}
          {token ? (
            <View testID="staff-invite-token" style={styles.tokenBox}>
              <Text style={[type.labelSm, { color: colors.onSurfaceVariant }]}>
                Send this link now — it will not be shown again
              </Text>
              <Text selectable style={[type.bodySm, { color: colors.onSurface }]}>
                /staff/accept?token={token}
              </Text>
            </View>
          ) : null}
        </Card>

        {invitations.isLoading ? <LoadingState testID="staff-invite-loading" /> : null}
        {invitations.isError ? (
          <ErrorState
            message="The invitation list could not be loaded."
            onRetry={() => void invitations.refetch()}
            testID="staff-invite-error"
          />
        ) : null}
        {!invitations.isLoading && !invitations.isError && rows.length === 0 ? (
          <EmptyState
            title="No invitations yet"
            message="Invite the people who work at the counter, in the vehicles and at the depot."
            testID="staff-invite-empty"
          />
        ) : null}

        {rows.map((inv) => (
          <Card key={inv.id} testID={`staff-invite-row-${inv.id}`}>
            <DataRow label="Name" value={inv.name} testID={`staff-invite-name-${inv.id}`} />
            <DataRow label="Phone" value={inv.phone} testID={`staff-invite-phone-${inv.id}`} />
            <DataRow label="Role" value={roleLabel(inv.role)} testID={`staff-invite-role-${inv.id}`} />
            <DataRow
              label="Status"
              value={STATUS_LABELS[inv.status] ?? inv.status}
              testID={`staff-invite-status-${inv.id}`}
            />
            {inv.status === 'pending' ? (
              <SecondaryButton
                title="Revoke"
                onPress={() => {
                  void revokeInvite
                    .mutateAsync({ id: inv.id, saccoId })
                    .then(() => setNotice('Invitation revoked.'))
                    .catch((err) => setError(apiErrorMessage(err)));
                }}
                testID={`staff-invite-revoke-${inv.id}`}
              />
            ) : null}
            {inv.status === 'accepted' && inv.user_id ? (
              <SecondaryButton
                title="Retire staff member"
                onPress={() => {
                  void retire
                    .mutateAsync({ userId: inv.user_id as number, saccoId })
                    .then(() => setNotice('Membership retired — the person keeps their account.'))
                    .catch((err) => setError(apiErrorMessage(err)));
                }}
                testID={`staff-invite-retire-${inv.id}`}
              />
            ) : null}
          </Card>
        ))}

        {pending.length > 0 ? (
          <Text style={[type.bodySm, { color: colors.onSurfaceVariant }]}>
            {pending.length} invitation(s) waiting to be accepted.
          </Text>
        ) : null}

        <SecondaryButton
          title="Back"
          onPress={() => router.back()}
          fullWidth
          testID="staff-onboarding-back"
        />
      </View>
      <Snackbar message={notice ?? ''} visible={!!notice} onDismiss={() => setNotice(null)} testID="staff-onboarding-snackbar" />
      <Snackbar message={error ?? ''} visible={!!error} onDismiss={() => setError(null)} testID="staff-onboarding-error" />
    </Screen>
  );
}

const styles = StyleSheet.create({
  container: { gap: spacing.md, paddingBottom: spacing.xl },
  tokenBox: {
    marginTop: spacing.md,
    padding: spacing.md,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#0B60FE',
  },
});
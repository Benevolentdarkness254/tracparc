// People administration (D24) — the roster of everyone who belongs to a SACCO,
// staff and customers alike, and the reversible actions on those belongings.
//
// Nothing here deletes a person: a belonging is retired and restored, and the
// sign-in block is a separate TracPrac-staff-only move. The custody log must
// keep resolving its actors, so a person is never erased (D2/D19).
import React, { useDeferredValue, useState } from 'react';
import { View, Text, StyleSheet } from 'react-native';
import {
  Card,
  DangerButton,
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
import { radius, spacing, type } from '../../../src/theme/tokens';
import { useAuthStore } from '../../../src/lib/auth/authStore';
import { apiErrorMessage } from '../../../src/lib/api/client';
import { useWorkspaceSaccos } from '../../../src/features/workspace/useWorkspace';
import {
  usePeople,
  useReinstatePerson,
  useRetirePerson,
  useSetPersonBlocked,
} from '../../../src/features/people/usePeople';
import type { Person } from '../../../src/lib/api/people';

const ADMIN_ROLES = ['tech_admin', 'parcel_ops_manager'];

const ROLE_OPTIONS = [
  { value: '', label: 'Every role' },
  { value: 'parcel_ops_manager', label: 'Operations manager' },
  { value: 'depot_handler', label: 'Depot handler' },
  { value: 'vehicle_crew', label: 'Vehicle crew' },
  { value: 'observer', label: 'Observer' },
  { value: 'customer', label: 'Customer' },
];

const STATUS_OPTIONS = [
  { value: '', label: 'Active and retired' },
  { value: 'active', label: 'Active only' },
  { value: 'retired', label: 'Retired only' },
];

const EVENT_VERB: Record<string, string> = {
  retired: 'Retired',
  reinstated: 'Reinstated',
  blocked: 'Sign-in blocked',
  unblocked: 'Sign-in restored',
};

type Tone = 'neutral' | 'danger' | 'success';

function ToneChip({ label, tone, testID }: { label: string; tone: Tone; testID?: string }) {
  const { colors } = useTheme();
  const palette =
    tone === 'danger'
      ? { bg: colors.errorContainer, fg: colors.onErrorContainer }
      : tone === 'success'
        ? { bg: colors.secondaryContainer, fg: colors.onSecondaryContainer }
        : { bg: colors.surfaceContainer, fg: colors.onSurfaceVariant };
  return (
    <View testID={testID} accessibilityLabel={label} style={[styles.chip, { backgroundColor: palette.bg }]}>
      <Text style={[type.labelSm, { color: palette.fg }]}>{label}</Text>
    </View>
  );
}

// A plain ISO date. Deliberately not toLocaleDateString: the same roster must
// read identically on device and web, and Hermes does not always ship Intl.
function isoDate(value: string): string {
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return '';
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export default function PeopleScreen() {
  const { colors } = useTheme();
  const role = useAuthStore((s) => s.identity?.role);
  const scope = useAuthStore((s) => s.identity?.scope);
  const identitySacco = useAuthStore((s) => s.identity?.saccoId);
  const identityUser = useAuthStore((s) => s.identity?.userId);
  const allowed = !!role && ADMIN_ROLES.includes(role);
  const isPlatform = scope === 'platform';

  const directory = useWorkspaceSaccos(isPlatform);

  const [chosenSacco, setChosenSacco] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState<string | null>('');
  const [statusFilter, setStatusFilter] = useState<string | null>('');
  const [note, setNote] = useState('');
  // One inline confirmation at a time: { userId, kind: 'retire' | 'block' }.
  const [pending, setPending] = useState<{ userId: number; kind: 'retire' | 'block' } | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Typing must not fire a roster request per keystroke on a phone.
  const deferredSearch = useDeferredValue(search);

  const saccoId = chosenSacco
    ? Number(chosenSacco)
    : identitySacco
      ? Number(identitySacco)
      : undefined;

  const roster = usePeople({
    saccoId,
    role: roleFilter || undefined,
    status: statusFilter || undefined,
    q: deferredSearch.trim() || undefined,
  });
  const retire = useRetirePerson();
  const reinstate = useReinstatePerson();
  const block = useSetPersonBlocked();
  const busy = retire.isPending || reinstate.isPending || block.isPending;

  const people = roster.data?.people ?? [];
  const activeCount = roster.data?.active_count ?? 0;
  const opsCount = roster.data?.ops_manager_count ?? 0;
  const canBlock = roster.data?.can_block_sign_in ?? false;

  const noteFor = () => note.trim() || undefined;

  async function onRetire(p: Person) {
    setPending(null);
    try {
      await retire.mutateAsync({ userId: p.user_id, saccoId, note: noteFor() });
      setNote('');
      setNotice(`${p.name} no longer belongs here. Their history is kept — reinstate to undo.`);
    } catch (err) {
      setError(apiErrorMessage(err));
    }
  }

  async function onReinstate(p: Person) {
    try {
      const res = await reinstate.mutateAsync({ userId: p.user_id, saccoId, note: noteFor() });
      setNote('');
      setNotice(
        res.blocked
          ? `${p.name} is back on the roster, but their sign-in stays blocked.`
          : `${p.name} is back on the roster.`,
      );
    } catch (err) {
      setError(apiErrorMessage(err));
    }
  }

  async function onBlock(p: Person, blocked: boolean) {
    setPending(null);
    try {
      await block.mutateAsync({ userId: p.user_id, blocked, saccoId, note: noteFor() });
      setNote('');
      setNotice(
        blocked
          ? `${p.name} can no longer sign in anywhere. Their records stay.`
          : `${p.name} can sign in again.`,
      );
    } catch (err) {
      setError(apiErrorMessage(err));
    }
  }

  if (!allowed) {
    return (
      <Screen title="People" testID="people-screen">
        <EmptyState
          icon="lock-outline"
          title="People administration"
          message="The roster is available to operations managers and tech admins."
          testID="people-forbidden"
        />
      </Screen>
    );
  }

  return (
    <Screen title="People" testID="people-screen">
      <View style={styles.container}>
        <Text style={[type.bodySm, { color: colors.onSurfaceVariant }]}>
          Everyone who belongs to this SACCO — staff and customers, active and retired. Retiring
          ends a belonging; it never deletes the person or their custody history.
        </Text>

        {isPlatform ? (
          <SelectField
            label="SACCO"
            value={chosenSacco ?? (identitySacco ? String(identitySacco) : null)}
            options={(directory.data ?? []).map((s) => ({ value: String(s.id), label: s.name }))}
            onSelect={(v) => setChosenSacco(v)}
            disabled={directory.isLoading}
            testID="people-sacco-filter"
          />
        ) : null}

        <FormField
          label="Search"
          placeholder="Name or phone number"
          value={search}
          onChangeText={setSearch}
          autoCapitalize="none"
          testID="people-search"
        />
        <View style={styles.filters}>
          <View style={styles.filter}>
            <SelectField
              label="Role"
              value={roleFilter}
              options={ROLE_OPTIONS}
              onSelect={(v) => setRoleFilter(v)}
              testID="people-role-filter"
            />
          </View>
          <View style={styles.filter}>
            <SelectField
              label="Status"
              value={statusFilter}
              options={STATUS_OPTIONS}
              onSelect={(v) => setStatusFilter(v)}
              testID="people-status-filter"
            />
          </View>
        </View>

        <FormField
          label="Note for your next action"
          placeholder="Why you are doing it — recorded on the audit line"
          value={note}
          onChangeText={setNote}
          testID="people-note"
        />

        {roster.isLoading ? <LoadingState label="Loading the roster…" testID="people-loading" /> : null}
        {roster.isError ? (
          <ErrorState
            message="The roster could not be loaded."
            onRetry={() => void roster.refetch()}
            testID="people-error"
          />
        ) : null}

        {!roster.isLoading && !roster.isError ? (
          <Text testID="people-summary" style={[type.labelMd, { color: colors.onSurface }]}>
            {`${activeCount} active · ${opsCount} operations manager${opsCount === 1 ? '' : 's'}`}
          </Text>
        ) : null}

        {!roster.isLoading && !roster.isError && people.length === 0 ? (
          <EmptyState
            title="Nobody matches"
            message="No belonging in this SACCO matches the current filters."
            testID="people-empty"
          />
        ) : null}

        {people.map((p) => {
          const isSelf = String(p.user_id) === String(identityUser);
          const retired = p.status !== 'active';
          const soleOps =
            !retired && p.role === 'parcel_ops_manager' && opsCount <= 1;
          const confirmRetire = pending?.userId === p.user_id && pending.kind === 'retire';
          const confirmBlock = pending?.userId === p.user_id && pending.kind === 'block';
          return (
            <Card key={p.user_id} testID={`person-row-${p.user_id}`} style={styles.row}>
              <Text style={[type.headlineSm, { color: colors.onSurface }]}>{p.name}</Text>
              <View style={styles.rowMeta}>
                <ToneChip
                  label={p.role.replace(/_/g, ' ')}
                  tone="neutral"
                  testID={`person-role-${p.user_id}`}
                />
                <ToneChip
                  label={retired ? 'Retired' : 'Active'}
                  tone={retired ? 'danger' : 'success'}
                  testID={`person-status-${p.user_id}`}
                />
                {p.blocked ? (
                  <ToneChip
                    label="Sign-in blocked"
                    tone="danger"
                    testID={`person-blocked-${p.user_id}`}
                  />
                ) : null}
              </View>
              <DataRow label="Phone" value={p.phone} testID={`person-phone-${p.user_id}`} />
              <DataRow
                label="Joined"
                value={isoDate(p.joined_at)}
                testID={`person-joined-${p.user_id}`}
              />
              {p.last_event ? (
                <Text
                  testID={`person-event-${p.user_id}`}
                  style={[type.bodySm, { color: colors.onSurfaceVariant }]}
                >
                  {`${EVENT_VERB[p.last_event.action] ?? p.last_event.action} by ${
                    p.last_event.actor_name
                  } · ${isoDate(p.last_event.at)}${
                    p.last_event.note ? ` · “${p.last_event.note}”` : ''
                  }`}
                </Text>
              ) : null}

              {isSelf ? (
                <Text style={[type.bodySm, { color: colors.onSurfaceVariant }]}>
                  This is you — you cannot retire or block your own account here.
                </Text>
              ) : null}
              {!isSelf && soleOps ? (
                <Text
                  testID={`person-sole-ops-${p.user_id}`}
                  style={[type.bodySm, { color: colors.onSurfaceVariant }]}
                >
                  The only operations manager — a SACCO must keep one.
                </Text>
              ) : null}

              {confirmRetire ? (
                <View style={styles.confirm}>
                  <Text style={[type.bodySm, { color: colors.onSurface }]}>
                    {`Retire ${p.name} from this SACCO? Their records stay and you can reinstate.`}
                  </Text>
                  <DangerButton
                    title="Confirm retire"
                    onPress={() => void onRetire(p)}
                    loading={retire.isPending}
                    disabled={busy}
                    fullWidth
                    testID={`person-retire-confirm-${p.user_id}`}
                  />
                  <SecondaryButton
                    title="Cancel"
                    onPress={() => setPending(null)}
                    disabled={busy}
                    fullWidth
                    testID={`person-retire-cancel-${p.user_id}`}
                  />
                </View>
              ) : null}

              {confirmBlock ? (
                <View style={styles.confirm}>
                  <Text style={[type.bodySm, { color: colors.onSurface }]}>
                    {`Block ${p.name} from signing in anywhere on TracPrac? Their records stay.`}
                  </Text>
                  <DangerButton
                    title="Confirm block"
                    onPress={() => void onBlock(p, true)}
                    loading={block.isPending}
                    disabled={busy}
                    fullWidth
                    testID={`person-block-confirm-${p.user_id}`}
                  />
                  <SecondaryButton
                    title="Cancel"
                    onPress={() => setPending(null)}
                    disabled={busy}
                    fullWidth
                    testID={`person-block-cancel-${p.user_id}`}
                  />
                </View>
              ) : null}

              {!confirmRetire && !confirmBlock ? (
                <View style={styles.actions}>
                  {retired ? (
                    <PrimaryButton
                      title="Reinstate"
                      onPress={() => void onReinstate(p)}
                      loading={reinstate.isPending}
                      disabled={busy}
                      fullWidth
                      testID={`person-reinstate-${p.user_id}`}
                    />
                  ) : (
                    <SecondaryButton
                      title="Retire"
                      onPress={() => setPending({ userId: p.user_id, kind: 'retire' })}
                      disabled={busy || isSelf || soleOps}
                      fullWidth
                      testID={`person-retire-${p.user_id}`}
                    />
                  )}
                  {canBlock && !isSelf ? (
                    p.blocked ? (
                      <SecondaryButton
                        title="Unblock sign-in"
                        onPress={() => void onBlock(p, false)}
                        loading={block.isPending}
                        disabled={busy}
                        fullWidth
                        testID={`person-unblock-${p.user_id}`}
                      />
                    ) : (
                      <SecondaryButton
                        title="Block sign-in"
                        onPress={() => setPending({ userId: p.user_id, kind: 'block' })}
                        disabled={busy || soleOps}
                        fullWidth
                        testID={`person-block-${p.user_id}`}
                      />
                    )
                  ) : null}
                </View>
              ) : null}
            </Card>
          );
        })}
      </View>

      <Snackbar
        message={notice ?? ''}
        visible={!!notice}
        onDismiss={() => setNotice(null)}
        testID="people-snackbar"
      />
      <Snackbar
        message={error ?? ''}
        visible={!!error}
        onDismiss={() => setError(null)}
        testID="people-error-snackbar"
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  container: { gap: spacing.md, paddingBottom: spacing.xl },
  filters: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.md },
  filter: { flexGrow: 1, flexBasis: 180 },
  row: { gap: spacing.xs },
  rowMeta: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  chip: {
    borderRadius: radius.full,
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.xs,
  },
  actions: { gap: spacing.sm, marginTop: spacing.sm },
  confirm: { gap: spacing.sm, marginTop: spacing.sm },
});

// Register parcel — DIRECT API write (the server creates the parcel AND its
// first registered custody event atomically). Unlike custody updates, this is
// not queued in the outbox: there is no parcel id to address until the server
// responds. On success we cache code→id so later offline events work.
//
// The form is role-shaped. Depot staff register FOR a sender, so they type
// both parties and may confirm the price/payment at the counter. A customer
// is the sender: their identity comes from the session/profile, the SACCO is
// chosen from their memberships (or the public directory for a first parcel),
// and the SACCO prices the parcel and takes payment at the counter. A customer
// never types their own identity, an internal route id, a charge, or a
// payment confirmation.
import React, { useState } from 'react';
import { View, Text, Pressable, StyleSheet } from 'react-native';
import { useRouter } from 'expo-router';
import { useQuery } from '@tanstack/react-query';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import {
  Card,
  DataRow,
  EmptyState,
  ErrorState,
  FormField,
  LoadingState,
  PrimaryButton,
  Screen,
  SelectField,
  Snackbar,
  type SelectOption,
} from '../../../src/components';
import { spacing, type } from '../../../src/theme/tokens';
import { endpoints } from '../../../src/lib/api/endpoints';
import { apiErrorMessage } from '../../../src/lib/api/client';
import { getMyMemberships } from '../../../src/lib/api/auth';
import { listPublicSaccos } from '../../../src/lib/api/onboarding';
import { rememberParcel, captureCustody } from '../../../src/lib/custody/capture';
import { useSyncStore } from '../../../src/lib/sync/syncService';
import { useAuthStore } from '../../../src/lib/auth/authStore';
import { useProfile } from '../../../src/features/account/useProfile';
import { useTheme } from '../../../src/theme/ThemeProvider';

const E164 = /^\+[1-9]\d{6,14}$/;

export default function RegisterParcel() {
  const router = useRouter();
  const { colors } = useTheme();
  const runSync = useSyncStore((s) => s.run);
  const role = useAuthStore((s) => s.identity?.role);
  const isCustomer = role === 'customer' || role === 'sender' || role === 'recipient';
  const profile = useProfile(isCustomer);

  const [saccoId, setSaccoId] = useState<string | null>(null);
  const [routeId, setRouteId] = useState<string | null>(null);
  const [manualRouteId, setManualRouteId] = useState('');
  const [senderName, setSenderName] = useState('');
  const [senderPhone, setSenderPhone] = useState('');
  const [recipientName, setRecipientName] = useState('');
  const [recipientPhone, setRecipientPhone] = useState('');
  // Booking block (depot handler / ops): the state machine requires
  // price_confirmed before payment_confirmed, so the checkbox implies both.
  const [sizeClass, setSizeClass] = useState<string | null>(null);
  const [charge, setCharge] = useState('');
  const [paymentConfirmed, setPaymentConfirmed] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const sizeOptions: SelectOption[] = [
    { value: 'small', label: 'Small' },
    { value: 'medium', label: 'Medium' },
    { value: 'large', label: 'Large' },
  ];

  // A customer picks the SACCO the parcel is filed under. Their memberships
  // come first; the public directory covers a first parcel with a new SACCO,
  // which writeSacco joins automatically (D18).
  const membershipsQuery = useQuery({
    queryKey: ['my-memberships'],
    queryFn: getMyMemberships,
    enabled: isCustomer,
    staleTime: 60_000,
  });
  const publicSaccosQuery = useQuery({
    queryKey: ['public-saccos'],
    queryFn: listPublicSaccos,
    enabled: isCustomer,
    staleTime: 60_000,
  });

  const saccoOptions: SelectOption[] = [];
  const seenSaccos = new Set<string>();
  for (const m of membershipsQuery.data?.memberships ?? []) {
    const value = String(m.sacco_id);
    if (!seenSaccos.has(value)) {
      seenSaccos.add(value);
      saccoOptions.push({ value, label: m.sacco_name });
    }
  }
  for (const s of publicSaccosQuery.data ?? []) {
    const value = String(s.id);
    if (s.public_signup && !seenSaccos.has(value)) {
      seenSaccos.add(value);
      saccoOptions.push({ value, label: s.name });
    }
  }
  const effectiveSaccoId =
    saccoId ?? (saccoOptions.length === 1 ? saccoOptions[0]?.value ?? null : null);

  // Staff read the tenant mirror. A customer names the SACCO, and the server
  // exposes only the route picker for that SACCO (D17/D18).
  const routesQuery = useQuery({
    queryKey: [
      'registry-routes-register',
      isCustomer ? `sacco:${effectiveSaccoId ?? ''}` : 'tenant',
    ],
    queryFn: () =>
      endpoints.getRoutes(isCustomer && effectiveSaccoId ? Number(effectiveSaccoId) : undefined),
    enabled: !isCustomer || !!effectiveSaccoId,
  });
  const routeRows = routesQuery.data ?? [];
  const routeOptions: SelectOption[] = routeRows.map((r) => ({
    value: r.id ?? '',
    label: [r.origin, r.destination].filter(Boolean).join(' → ') || r.name || `Route ${r.id}`,
  }));
  // A customer thinks in destinations, not internal route ids. When two
  // routes serve the same destination the origin disambiguates them.
  const destinationCounts = routeRows.reduce<Record<string, number>>((counts, r) => {
    const destination = r.destination || r.name || '';
    counts[destination] = (counts[destination] ?? 0) + 1;
    return counts;
  }, {});
  const destinationOptions: SelectOption[] = routeRows.map((r) => {
    const destination = r.destination || r.name || `Route ${r.id}`;
    return {
      value: r.id ?? '',
      label:
        (destinationCounts[destination] ?? 0) > 1 && r.origin
          ? `${destination} (from ${r.origin})`
          : destination,
    };
  });

  // A route value may come from a picker option (id) or the staff-only manual
  // fallback. A customer never types an internal route id.
  const effectiveRouteId = routeId ?? (isCustomer ? '' : manualRouteId.trim());
  const numericRoute = Number(effectiveRouteId);
  const senderNameValue = isCustomer ? (profile.data?.name ?? '').trim() : senderName.trim();
  const senderPhoneValue = isCustomer ? (profile.data?.phone ?? '').trim() : senderPhone.trim();
  const valid =
    Number.isInteger(numericRoute) &&
    numericRoute > 0 &&
    (!isCustomer || (!!effectiveSaccoId && !!profile.data)) &&
    senderNameValue.length > 0 &&
    E164.test(senderPhoneValue) &&
    recipientName.trim().length > 0 &&
    E164.test(recipientPhone) &&
    (isCustomer || !paymentConfirmed || (sizeClass !== null && Number(charge) > 0));

  async function submit() {
    if (!valid) {
      setError(
        isCustomer
          ? 'Choose the SACCO and route, and enter a valid recipient (phone in +254… format).'
          : paymentConfirmed
            ? 'Choose a route, enter both parties (phones in +254… format), a size class and a charge to confirm payment.'
            : 'Choose a route and enter valid details for both parties (phones in +254… format).',
      );
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const created = await endpoints.registerParcel({
        route_id: numericRoute,
        sender_name: senderNameValue,
        sender_phone: senderPhoneValue,
        recipient_name: recipientName.trim(),
        recipient_phone: recipientPhone.trim(),
        ...(isCustomer && effectiveSaccoId ? { sacco_id: Number(effectiveSaccoId) } : {}),
      });
      rememberParcel(created.id, created.code);
      if (!isCustomer && paymentConfirmed && sizeClass) {
        // Queue both events through the offline outbox (the parcel id is now
        // cached), then flush immediately — auto-sync retries on reconnect.
        await captureCustody({
          parcelCode: created.code,
          eventType: 'price_confirmed',
          payload: { size_class: sizeClass, charge: Number(charge) },
        });
        await captureCustody({
          parcelCode: created.code,
          eventType: 'payment_confirmed',
          payload: {},
        });
        void runSync();
      }
      router.replace({ pathname: '/parcels/[code]', params: { code: created.code } });
    } catch (e) {
      setError(apiErrorMessage(e));
    } finally {
      setSaving(false);
    }
  }

  // A vehicle crew member drives a route: they take custody of parcels that
  // depot staff registered, they never create one (ANCHOR §8). The server
  // refuses the write too — the screen refuses it first, with a reason.
  if (role === 'vehicle_crew') {
    return (
      <Screen title="Register parcel" onBack={() => router.back()} testID="register-screen">
        <EmptyState
          title="Crew cannot register parcels"
          message="Only depot staff and managers register new parcels. A vehicle crew member records custody for the parcels on their vehicle."
          testID="register-blocked"
        />
      </Screen>
    );
  }

  if (isCustomer && profile.isLoading) {
    return (
      <Screen title="Register parcel" onBack={() => router.back()} testID="register-screen">
        <LoadingState label="Loading your details…" testID="register-profile-loading" />
      </Screen>
    );
  }
  if (isCustomer && (profile.isError || !profile.data)) {
    return (
      <Screen title="Register parcel" onBack={() => router.back()} testID="register-screen">
        <ErrorState
          message="We could not load your name and phone number."
          onRetry={() => void profile.refetch()}
          testID="register-profile-error"
        />
      </Screen>
    );
  }

  return (
    <Screen
      title={isCustomer ? 'Send a parcel' : 'Register parcel'}
      onBack={() => router.back()}
      testID="register-screen"
    >
      {isCustomer ? (
        <>
          <Card testID="register-sender-card">
            <Text style={[type.labelMd, { color: colors.onSurfaceVariant }]}>Sender</Text>
            <Text testID="register-sender-name" style={[type.bodyMd, { color: colors.onSurface }]}>
              {profile.data?.name}
            </Text>
            <Text testID="register-sender-phone" style={[type.bodySm, { color: colors.onSurfaceVariant }]}>
              {profile.data?.phone}
            </Text>
          </Card>
          {saccoOptions.length > 1 ? (
            <SelectField
              label="SACCO"
              value={effectiveSaccoId}
              options={saccoOptions}
              onSelect={(value) => {
                setSaccoId(value);
                // A route id belongs to the previous SACCO; keeping it would
                // file the parcel under a route the new SACCO does not own.
                setRouteId(null);
              }}
              placeholder="Choose a SACCO…"
              testID="register-sacco"
            />
          ) : saccoOptions.length === 1 ? (
            <DataRow label="SACCO" value={saccoOptions[0]?.label ?? ''} testID="register-sacco-name" />
          ) : membershipsQuery.isLoading || publicSaccosQuery.isLoading ? (
            <LoadingState label="Loading SACCOs…" testID="register-saccos-loading" />
          ) : (
            <EmptyState
              title="No SACCO available"
              message="No SACCO is accepting new customers right now."
              testID="register-saccos-empty"
            />
          )}
        </>
      ) : null}

      {isCustomer ? (
        !effectiveSaccoId ? null :
        routesQuery.isLoading ? (
          <LoadingState label="Loading routes…" testID="register-routes-loading" />
        ) : routesQuery.isError ? (
          <ErrorState
            message="Could not load routes for this SACCO."
            onRetry={() => void routesQuery.refetch()}
            testID="register-routes-error"
          />
        ) : destinationOptions.length > 0 ? (
          <SelectField
            label="Destination"
            value={routeId}
            options={destinationOptions}
            onSelect={setRouteId}
            placeholder="Where is the parcel going?"
            testID="register-destination"
          />
        ) : (
          <EmptyState
            title="No destinations available"
            message="This SACCO has not published a route yet."
            testID="register-routes-empty"
          />
        )
      ) : routeOptions.length > 0 ? (
        <SelectField
          label="Route"
          value={routeId}
          options={routeOptions}
          onSelect={setRouteId}
          placeholder="Select a route…"
          testID="register-route"
        />
      ) : (
        <FormField
          label="Route id (manual — no SACCO routes imported)"
          value={manualRouteId}
          onChangeText={setManualRouteId}
          keyboardType="number-pad"
          placeholder="e.g. 1"
          required
          testID="register-route"
        />
      )}

      {!isCustomer ? (
        <>
          <FormField label="Sender name" value={senderName} onChangeText={setSenderName} required testID="register-sender-name" />
          <FormField
            label="Sender phone"
            value={senderPhone}
            onChangeText={setSenderPhone}
            keyboardType="phone-pad"
            placeholder="+254700000000"
            required
            testID="register-sender-phone"
          />
        </>
      ) : null}

      <FormField label="Recipient name" value={recipientName} onChangeText={setRecipientName} required testID="register-recipient-name" />
      <FormField
        label="Recipient phone"
        value={recipientPhone}
        onChangeText={setRecipientPhone}
        keyboardType="phone-pad"
        placeholder="+254700000000"
        required
        testID="register-recipient-phone"
      />

      {isCustomer ? (
        <Text testID="register-customer-note" style={[type.bodySm, { color: colors.onSurfaceVariant }]}>
          The SACCO confirms the parcel size, price and payment at the counter. You only need the
          recipient’s details and the route.
        </Text>
      ) : (
        <>
          <SelectField
            label="Size class"
            value={sizeClass}
            options={sizeOptions}
            onSelect={setSizeClass}
            placeholder="Select size…"
            testID="register-size-class"
          />
          <FormField
            label="Charge (KES)"
            value={charge}
            onChangeText={setCharge}
            keyboardType="numeric"
            placeholder="e.g. 450"
            required={paymentConfirmed}
            testID="register-charge"
          />
          <Pressable
            testID="register-payment-confirmed"
            accessibilityRole="checkbox"
            accessibilityState={{ checked: paymentConfirmed }}
            accessibilityLabel="Payment confirmed"
            onPress={() => setPaymentConfirmed((v) => !v)}
            style={({ pressed }) => [styles.checkboxRow, { opacity: pressed ? 0.7 : 1 }]}
          >
            <MaterialCommunityIcons
              name={paymentConfirmed ? 'checkbox-marked' : 'checkbox-blank-outline'}
              size={22}
              color={paymentConfirmed ? colors.primary : colors.onSurfaceVariant}
            />
            <Text style={[type.labelMd, { color: colors.onSurface }]}>Payment confirmed</Text>
          </Pressable>
        </>
      )}

      <View style={{ marginTop: spacing.md }}>
        <PrimaryButton
          title={isCustomer ? 'Send parcel' : 'Register parcel'}
          onPress={() => void submit()}
          loading={saving}
          disabled={!valid || saving}
          fullWidth
          testID="register-submit"
        />
      </View>
      <Snackbar message={error ?? ''} visible={!!error} onDismiss={() => setError(null)} testID="register-snackbar" />
    </Screen>
  );
}

const styles = StyleSheet.create({
  checkboxRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingVertical: spacing.sm,
  },
});
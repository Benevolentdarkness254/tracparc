// Register parcel — DIRECT API write (the server creates the parcel AND its
// first registered custody event atomically). Unlike custody updates, this is
// not queued in the outbox: there is no parcel id to address until the server
// responds. On success we cache code→id so later offline events work.
// The route comes from the SACCO reference-data mirror (read-only API); when
// no routes have been imported yet the operator may still enter an id manually.
import React, { useState } from 'react';
import { View, Text, Pressable, StyleSheet } from 'react-native';
import { useRouter } from 'expo-router';
import { useQuery } from '@tanstack/react-query';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { Screen, FormField, PrimaryButton, Snackbar, SelectField, EmptyState, type SelectOption } from '../../../src/components';
import { spacing, type } from '../../../src/theme/tokens';
import { endpoints } from '../../../src/lib/api/endpoints';
import { apiErrorMessage } from '../../../src/lib/api/client';
import { rememberParcel, captureCustody } from '../../../src/lib/custody/capture';
import { useSyncStore } from '../../../src/lib/sync/syncService';
import { useAuthStore } from '../../../src/lib/auth/authStore';
import { useTheme } from '../../../src/theme/ThemeProvider';

const E164 = /^\+[1-9]\d{6,14}$/;

export default function RegisterParcel() {
  const router = useRouter();
  const { colors } = useTheme();
  const runSync = useSyncStore((s) => s.run);
  const role = useAuthStore((s) => s.identity?.role);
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

  // Active-only mirror; never blocks registration if the registry is empty.
  const routesQuery = useQuery({ queryKey: ['registry-routes-register'], queryFn: endpoints.getRoutes });
  const routeOptions: SelectOption[] = (routesQuery.data ?? []).map((r) => ({
    value: r.id ?? '',
    label: [r.origin, r.destination].filter(Boolean).join(' → ') || r.name || `Route ${r.id}`,
  }));

  // A route value may come from a picker option (id) or manual entry.
  const effectiveRouteId = routeId ?? manualRouteId.trim();
  const numericRoute = Number(effectiveRouteId);
  const valid =
    Number.isInteger(numericRoute) && numericRoute > 0 &&
    senderName.trim().length > 0 && E164.test(senderPhone) &&
    recipientName.trim().length > 0 && E164.test(recipientPhone) &&
    (!paymentConfirmed || (sizeClass !== null && Number(charge) > 0));

  async function submit() {
    if (!valid) {
      setError(
        paymentConfirmed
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
        sender_name: senderName.trim(),
        sender_phone: senderPhone.trim(),
        recipient_name: recipientName.trim(),
        recipient_phone: recipientPhone.trim(),
      });
      rememberParcel(created.id, created.code);
      if (paymentConfirmed && sizeClass) {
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

  return (
    <Screen title="Register parcel" onBack={() => router.back()} testID="register-screen">
      {routeOptions.length > 0 ? (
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
      <View style={{ marginTop: spacing.md }}>
        <PrimaryButton
          title="Register parcel"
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

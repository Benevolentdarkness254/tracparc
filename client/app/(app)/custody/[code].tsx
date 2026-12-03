// Custody capture: the event is queued via capture() (outbox), never POSTed
// directly, and the role decides which forms are offered — the screen never
// offers an event the server's role matrix would refuse.
import React, { useState } from 'react';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useQuery } from '@tanstack/react-query';
import { View, ScrollView, Text, StyleSheet, Pressable } from 'react-native';
import { Screen, FormField, PrimaryButton, Card, StatusChip, SelectField, EmptyState, type SelectOption } from '../../../src/components';
import { useTheme } from '../../../src/theme/ThemeProvider';
import { radius, spacing, type } from '../../../src/theme/tokens';
import { captureCustody } from '../../../src/lib/custody/capture';
import { endpoints } from '../../../src/lib/api/endpoints';
import { useAuthStore } from '../../../src/lib/auth/authStore';
import { EVENT_FORMS, formsForRole } from '../../../src/features/custody/eventForms';

export default function CustodyCaptureScreen() {
  const { code = '' } = useLocalSearchParams<{ code: string }>();
  const router = useRouter();
  const { colors } = useTheme();
  const role = useAuthStore((s) => s.identity?.role);
  const [selected, setSelected] = useState(EVENT_FORMS[0]!.type);
  const [values, setValues] = useState<Record<string, string>>({});
  const [savedUuid, setSavedUuid] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  // One form per action the role may originate (ANCHOR §9).
  const forms = formsForRole(role);
  const effective = forms.some((f) => f.type === selected) ? selected : forms[0]?.type;
  const form = forms.find((f) => f.type === effective);

  // Registry lookups follow the EFFECTIVE form, never the raw selection.
  const hasVehicleField = !!form?.fields.some((f) => f.key === 'vehicle_id');
  // in_transit's `depot` is a route-stage label, so it stays free text.
  const usesDepotPicker =
    form !== undefined && form.type !== 'in_transit' && form.fields.some((f) => f.key === 'depot');

  // Active-only vehicle mirror for the dispatched form; manual entry if empty.
  const vehiclesQuery = useQuery({ queryKey: ['registry-vehicles-dispatch'], queryFn: endpoints.getVehicles, enabled: hasVehicleField });
  const vehicleOptions: SelectOption[] = (vehiclesQuery.data ?? []).map((v) => ({
    value: v.id ?? '',
    label: [v.plate, v.capacity_kg ? `${v.capacity_kg} kg` : ''].filter(Boolean).join(' · ') || `Vehicle ${v.id}`,
  }));

  // Depot mirror: the name is both label and value, because the custody payload
  // carries the depot's name. An empty registry falls back to free text.
  const depotsQuery = useQuery({ queryKey: ['registry-depots'], queryFn: endpoints.getDepots, enabled: usesDepotPicker });
  const depotOptions: SelectOption[] = (depotsQuery.data ?? []).map((d) => ({
    value: d.name ?? '',
    label: d.name ?? '',
  }));

  function setValue(key: string, value: string) {
    setValues((current) => ({ ...current, [key]: value }));
  }

  async function save() {
    setError(null);
    setSaving(true);
    try {
      if (!form) throw new Error('This role cannot record custody events for the parcel.');
      const payload: Record<string, unknown> = {};
      for (const field of form.fields) {
        const raw = values[field.key] ?? '';
        if (field.required && !raw) throw new Error(`${field.label} is required`);
        if (raw) payload[field.key] = field.numeric ? Number(raw) : raw;
      }
      const uuid = await captureCustody({ parcelCode: code, eventType: form.type, payload });
      setSavedUuid(uuid);
      setValues({});
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save on device');
    } finally {
      setSaving(false);
    }
  }

  // Customers never originate custody events (ANCHOR §8).
  if (role === 'customer' || role === 'sender' || role === 'recipient') {
    return (
      <Screen title={`Record custody — ${code}`} onBack={() => router.back()} testID="custody-capture">
        <EmptyState
          title="Staff only"
          message="Custody events are recorded by depot staff and vehicle crew."
          testID="custody-capture-forbidden"
        />
      </Screen>
    );
  }

  return (
    <Screen title={`Record custody — ${code}`} onBack={() => router.back()} testID="custody-capture">
      <ScrollView testID="custody-form" keyboardShouldPersistTaps="handled">
        <View style={styles.eventPicker}>
          {forms.map((option) => (
            <Pressable
              key={option.type}
              testID={`event-option-${option.type}`}
              accessibilityRole="button"
              accessibilityLabel={option.label}
              accessibilityState={{ selected: option.type === effective }}
              onPress={() => {
                setSelected(option.type);
                setSavedUuid(null);
              }}
              style={[
                styles.eventChip,
                {
                  borderColor: option.type === effective ? colors.primary : colors.outlineVariant,
                  backgroundColor: option.type === effective ? colors.surfaceContainer : colors.card,
                },
              ]}
            >
              <Text
                style={[
                  type.labelSm,
                  { color: option.type === effective ? colors.primary : colors.onSurfaceVariant },
                ]}
              >
                {option.label}
              </Text>
            </Pressable>
          ))}
        </View>
        <Card testID="custody-fields">
          {(form?.fields ?? []).map((field) => {
            if (field.key === 'vehicle_id' && vehicleOptions.length > 0) {
              return (
                <SelectField
                  key={field.key}
                  label={field.label}
                  value={values[field.key] ?? null}
                  options={vehicleOptions}
                  onSelect={(v) => setValue(field.key, v)}
                  placeholder="Select a vehicle…"
                  testID={`custody-${field.key}`}
                />
              );
            }
            // Depot from our registry; free text only while the registry is empty.
            if (field.key === 'depot' && usesDepotPicker && depotOptions.length > 0) {
              return (
                <SelectField
                  key={field.key}
                  label={field.label}
                  value={values[field.key] ?? null}
                  options={depotOptions}
                  onSelect={(v) => setValue(field.key, v)}
                  placeholder="Select a depot…"
                  testID={`custody-${field.key}`}
                />
              );
            }
            return (
              <FormField
                key={field.key}
                label={field.label}
                placeholder={field.placeholder}
                value={values[field.key] ?? ''}
                onChangeText={(text) => setValue(field.key, text)}
                keyboardType={field.numeric ? 'decimal-pad' : 'default'}
                required={field.required}
                testID={`custody-${field.key}`}
              />
            );
          })}
          {error ? (
            <Text testID="custody-error" style={[type.bodySm, { color: colors.error }]}>
              {error}
            </Text>
          ) : null}
        </Card>
        <PrimaryButton
          title={saving ? 'Saving…' : 'Save on device'}
          onPress={() => void save()}
          loading={saving}
          disabled={!form}
          fullWidth
          testID="custody-save"
        />
        {savedUuid ? (
          <View testID="custody-saved" style={styles.saved}>
            <StatusChip status="registered" testID="custody-saved-chip" />
            <Text style={[type.bodySm, { color: colors.onSurfaceVariant }]}>
              Saved on device — will sync when online · {savedUuid.slice(0, 8)}
            </Text>
          </View>
        ) : null}
      </ScrollView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  eventPicker: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm, marginBottom: spacing.md },
  eventChip: { borderWidth: 1, borderRadius: radius.full, paddingHorizontal: spacing.md, paddingVertical: spacing.sm },
  saved: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, marginTop: spacing.md },
});

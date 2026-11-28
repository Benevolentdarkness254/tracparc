// Exemplar B — WRITE-HEAVY / offline custody capture. Flash builder clones this
// for one-action forms. The event is queued via capture() (outbox), NEVER by
// calling POST /v1/events directly — that would break the offline guarantee.
import React, { useState } from 'react';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useQuery } from '@tanstack/react-query';
import { View, ScrollView, Text, StyleSheet, Pressable } from 'react-native';
import { Screen, FormField, PrimaryButton, Card, StatusChip, SelectField, type SelectOption } from '../../../src/components';
import { useTheme } from '../../../src/theme/ThemeProvider';
import { radius, spacing, type } from '../../../src/theme/tokens';
import { captureCustody } from '../../../src/lib/custody/capture';
import { endpoints } from '../../../src/lib/api/endpoints';
import { EVENT_FORMS, formFor } from '../../../src/features/custody/eventForms';

export default function CustodyCaptureScreen() {
  const { code = '' } = useLocalSearchParams<{ code: string }>();
  const router = useRouter();
  const { colors } = useTheme();
  const [selected, setSelected] = useState(EVENT_FORMS[0]!.type);
  const [values, setValues] = useState<Record<string, string>>({});
  const [savedUuid, setSavedUuid] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const form = formFor(selected)!;

  // Active-only vehicle mirror for the dispatched form; manual entry if empty.
  const vehiclesQuery = useQuery({ queryKey: ['registry-vehicles-dispatch'], queryFn: endpoints.getVehicles, enabled: selected === 'dispatched' });
  const vehicleOptions: SelectOption[] = (vehiclesQuery.data ?? []).map((v) => ({
    value: v.id ?? '',
    label: [v.plate, v.capacity_kg ? `${v.capacity_kg} kg` : ''].filter(Boolean).join(' · ') || `Vehicle ${v.id}`,
  }));

  function setValue(key: string, value: string) {
    setValues((current) => ({ ...current, [key]: value }));
  }

  async function save() {
    setError(null);
    setSaving(true);
    try {
      const payload: Record<string, unknown> = {};
      for (const field of form.fields) {
        const raw = values[field.key] ?? '';
        if (field.required && !raw) throw new Error(`${field.label} is required`);
        if (raw) payload[field.key] = field.numeric ? Number(raw) : raw;
      }
      const uuid = await captureCustody({ parcelCode: code, eventType: selected, payload });
      setSavedUuid(uuid);
      setValues({});
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save on device');
    } finally {
      setSaving(false);
    }
  }

  return (
    <Screen title={`Record custody — ${code}`} onBack={() => router.back()} testID="custody-capture">
      <ScrollView testID="custody-form" keyboardShouldPersistTaps="handled">
        <View style={styles.eventPicker}>
          {EVENT_FORMS.map((option) => (
            <Pressable
              key={option.type}
              testID={`event-option-${option.type}`}
              accessibilityRole="button"
              accessibilityLabel={option.label}
              accessibilityState={{ selected: option.type === selected }}
              onPress={() => {
                setSelected(option.type);
                setSavedUuid(null);
              }}
              style={[
                styles.eventChip,
                {
                  borderColor: option.type === selected ? colors.primary : colors.outlineVariant,
                  backgroundColor: option.type === selected ? colors.surfaceContainer : colors.card,
                },
              ]}
            >
              <Text
                style={[
                  type.labelSm,
                  { color: option.type === selected ? colors.primary : colors.onSurfaceVariant },
                ]}
              >
                {option.label}
              </Text>
            </Pressable>
          ))}
        </View>
        <Card testID="custody-fields">
          {form.fields.map((field) =>
            field.key === 'vehicle_id' && vehicleOptions.length > 0 ? (
              <SelectField
                key={field.key}
                label={field.label}
                value={values[field.key] ?? null}
                options={vehicleOptions}
                onSelect={(v) => setValue(field.key, v)}
                placeholder="Select a vehicle…"
                testID={`custody-${field.key}`}
              />
            ) : (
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
            ),
          )}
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

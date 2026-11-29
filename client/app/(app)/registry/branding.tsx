// Per-SACCO branding editor for ops managers / tech admins (ANCHOR §17 D9).
// Sets the tenant's logo URL and brand colours; the client overlays them onto
// the refined default theme at runtime. "Reset" retires the branding row (D2) —
// it never deletes — and every surface falls back to the bundled default.
import React, { useState } from 'react';
import { View, Text, TextInput, Image, StyleSheet } from 'react-native';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Screen,
  Card,
  EmptyState,
  ErrorState,
  LoadingState,
  PrimaryButton,
  SecondaryButton,
  Snackbar,
} from '../../../src/components';
import { useTheme } from '../../../src/theme/ThemeProvider';
import { radius, spacing, type } from '../../../src/theme/tokens';
import type { SaccoBranding } from '../../../src/theme/branding';
import { useAuthStore } from '../../../src/lib/auth/authStore';
import { endpoints } from '../../../src/lib/api/endpoints';
import { apiErrorMessage } from '../../../src/lib/api/client';
import { DEFAULT_BRANDING } from '../../../src/theme/branding';

const ADMIN_ROLES = ['tech_admin', 'parcel_ops_manager'];

const HEX_RE = /^#[0-9a-fA-F]{6}$/;
const isColor = (s: string) => s === '' || HEX_RE.test(s);

const DEFAULT_PREVIEW = {
  primary: '#0B60FE',
  onPrimary: '#FFFFFF',
  secondary: '#3149C4',
  accent: '#0ACEFF',
} as const;

type Field = {
  key: keyof SaccoBranding;
  label: string;
  placeholder: string;
  accessibilityLabel: string;
};

const FIELDS: Field[] = [
  { key: 'logo_url', label: 'Logo URL', placeholder: 'https://…/logo.png', accessibilityLabel: 'Logo URL' },
  { key: 'primary_color', label: 'Primary colour', placeholder: '#0B60FE', accessibilityLabel: 'Primary colour' },
  { key: 'on_primary_color', label: 'On-primary (text on primary)', placeholder: '#FFFFFF', accessibilityLabel: 'On-primary colour' },
  { key: 'secondary_color', label: 'Secondary colour', placeholder: '#3149C4', accessibilityLabel: 'Secondary colour' },
  { key: 'accent_color', label: 'Accent colour', placeholder: '#0ACEFF', accessibilityLabel: 'Accent colour' },
];

function ColorSwatch({ value, fallback }: { value: string; fallback: string }) {
  const color = isColor(value) && value !== '' ? value : fallback;
  return <View style={[styles.swatch, { backgroundColor: color }]} testID={`swatch-${value || fallback}`} />;
}

export default function RegistryBrandingScreen() {
  const queryClient = useQueryClient();
  const role = useAuthStore((s) => s.identity?.role);
  const allowed = !!role && ADMIN_ROLES.includes(role);

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ['branding-admin'],
    queryFn: () => endpoints.getBranding(),
    enabled: allowed,
  });

  if (!allowed) {
    return (
      <Screen title="Branding" testID="branding-screen">
        <EmptyState
          icon="lock-outline"
          title="Registry administration"
          message="Branding is available to ops managers and tech admins"
          testID="branding-forbidden"
        />
      </Screen>
    );
  }

  return (
    <Screen title="Branding" testID="branding-screen">
      {isLoading ? (
        <LoadingState label="Loading branding…" testID="branding-loading" />
      ) : isError || !data ? (
        <ErrorState message="Could not load branding." onRetry={() => void refetch()} testID="branding-error" />
      ) : (
        <BrandingForm
          key={JSON.stringify(data)}
          initial={{ ...DEFAULT_BRANDING, ...data }}
          queryClient={queryClient}
        />
      )}
    </Screen>
  );
}

function BrandingForm({
  initial,
  queryClient,
}: {
  initial: SaccoBranding;
  queryClient: ReturnType<typeof useQueryClient>;
}) {
  const { colors } = useTheme();
  const [draft, setDraft] = useState<SaccoBranding>(initial);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const previewLogo = draft.logo_url.trim();

  function setField(key: keyof SaccoBranding, value: string) {
    setDraft((prev) => ({ ...prev, [key]: value }));
  }

  function validationError(): string | null {
    if (!isColor(draft.primary_color) || !isColor(draft.on_primary_color) ||
        !isColor(draft.secondary_color) || !isColor(draft.accent_color)) {
      return 'Colours must be #RRGGBB (e.g. #0B60FE) or left empty.';
    }
    if (draft.logo_url && !/^https?:\/\//i.test(draft.logo_url)) {
      return 'Logo URL must start with http:// or https://.';
    }
    return null;
  }

  async function invalidateAll() {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ['branding'] }),
      queryClient.invalidateQueries({ queryKey: ['branding-admin'] }),
    ]);
  }

  async function onSave() {
    const invalid = validationError();
    if (invalid) {
      setNotice(invalid);
      return;
    }
    setSaving(true);
    setNotice(null);
    try {
      await endpoints.putBranding({
        logo_url: draft.logo_url.trim(),
        primary_color: draft.primary_color.trim(),
        on_primary_color: draft.on_primary_color.trim(),
        secondary_color: draft.secondary_color.trim(),
        accent_color: draft.accent_color.trim(),
      });
      await invalidateAll();
      setNotice('Branding saved — the app will pick it up now.');
    } catch (error) {
      setNotice(apiErrorMessage(error));
    } finally {
      setSaving(false);
    }
  }

  async function onReset() {
    setSaving(true);
    setNotice(null);
    try {
      await endpoints.retireBranding();
      await invalidateAll();
      setDraft(DEFAULT_BRANDING);
      setNotice('Branding reset to the default theme.');
    } catch (error) {
      setNotice(apiErrorMessage(error));
    } finally {
      setSaving(false);
    }
  }

  return (
    <>
      <View style={styles.body}>
        <Text style={[type.bodyMd, { color: colors.onSurfaceVariant }]}>
          Colours must be #RRGGBB or left empty to keep the default. Empty fields use the bundled theme.
        </Text>

        <Card testID="branding-preview" style={styles.preview}>
          <View style={styles.previewRow}>
            {previewLogo ? (
              <Image
                testID="branding-preview-logo"
                source={{ uri: previewLogo }}
                resizeMode="contain"
                style={styles.previewLogo}
              />
            ) : (
              <View style={styles.previewLogoPlaceholder}>
                <Text style={[type.labelSm, { color: colors.onSurfaceVariant }]}>Default logo</Text>
              </View>
            )}
          </View>
          <View style={styles.swatches}>
            <ColorSwatch value={draft.primary_color} fallback={DEFAULT_PREVIEW.primary} />
            <ColorSwatch value={draft.secondary_color} fallback={DEFAULT_PREVIEW.secondary} />
            <ColorSwatch value={draft.accent_color} fallback={DEFAULT_PREVIEW.accent} />
          </View>
        </Card>

        {FIELDS.map((field) => (
          <View key={field.key} style={styles.field}>
            <Text style={[type.labelSm, { color: colors.onSurfaceVariant, marginBottom: spacing.xs }]}>
              {field.label}
            </Text>
            <TextInput
              testID={`branding-${field.key}`}
              accessibilityLabel={field.accessibilityLabel}
              placeholder={field.placeholder}
              placeholderTextColor={colors.onSurfaceVariant}
              autoCapitalize="none"
              autoCorrect={false}
              value={draft[field.key]}
              onChangeText={(value) => setField(field.key, value)}
              style={[
                type.labelMd,
                styles.input,
                { color: colors.onSurface, borderColor: colors.outlineVariant },
              ]}
            />
          </View>
        ))}

        <View style={styles.footer}>
          <SecondaryButton
            title="Reset to default"
            onPress={() => void onReset()}
            disabled={saving}
            testID="branding-reset"
          />
          <PrimaryButton
            title={saving ? 'Saving…' : 'Save branding'}
            onPress={() => void onSave()}
            disabled={saving}
            testID="branding-save"
          />
        </View>
      </View>
      <Snackbar
        message={notice ?? ''}
        visible={!!notice}
        onDismiss={() => setNotice(null)}
        testID="branding-snackbar"
      />
    </>
  );
}

const styles = StyleSheet.create({
  body: { gap: spacing.md },
  preview: { gap: spacing.md },
  previewRow: { alignItems: 'center' },
  previewLogo: { width: 160, height: 108 },
  previewLogoPlaceholder: {
    width: 160,
    height: 108,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderRadius: radius.base,
    padding: spacing.sm,
  },
  swatches: { flexDirection: 'row', gap: spacing.sm, justifyContent: 'center' },
  swatch: { width: 48, height: 48, borderRadius: radius.base },
  field: {},
  input: {
    minHeight: 48,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    borderWidth: 1,
    borderRadius: radius.base,
  },
  footer: { flexDirection: 'row', gap: spacing.sm },
});

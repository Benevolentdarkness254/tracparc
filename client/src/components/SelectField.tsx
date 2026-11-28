// SelectField — a labelled dropdown for reference-data pickers (routes,
// vehicles, depots, staff). Built on Paper's Menu so it inherits the resolved
// MD3 theme (light/dark) and needs no new dependency. Every option is a
// Pressable with a testID + accessibility label for Maestro/a11y.
import React, { useState } from 'react';
import { StyleSheet, View, Text } from 'react-native';
import { Menu } from 'react-native-paper';
import { useTheme } from '../theme/ThemeProvider';
import { spacing, radius, type } from '../theme/tokens';

export interface SelectOption {
  label: string;
  value: string;
}

export interface SelectFieldProps {
  label: string;
  value: string | null;
  options: SelectOption[];
  onSelect: (value: string) => void;
  placeholder?: string;
  error?: string | null;
  disabled?: boolean;
  testID?: string;
}

export function SelectField({
  label,
  value,
  options,
  onSelect,
  placeholder = 'Select…',
  error,
  disabled = false,
  testID,
}: SelectFieldProps) {
  const { colors } = useTheme();
  const [open, setOpen] = useState(false);
  const selected = options.find((o) => o.value === value);
  const borderColor = error ? colors.error : colors.outline;

  return (
    <View style={styles.wrap} testID={testID}>
      <Text style={[type.labelSm, { color: colors.onSurfaceVariant, marginBottom: spacing.xs }]}>{label}</Text>
      <Menu
        visible={open}
        onDismiss={() => setOpen(false)}
        anchor={
          <Menu.Item
            onPress={() => !disabled && setOpen(true)}
            disabled={disabled}
            title={selected?.label ?? placeholder}
            titleStyle={[
              type.bodyMd,
              { color: selected ? colors.onSurface : colors.onSurfaceVariant },
            ]}
            testID={`${testID ?? 'select'}-trigger`}
            accessibilityLabel={`${label}: ${selected?.label ?? placeholder}`}
            style={[
              styles.trigger,
              { backgroundColor: colors.card, borderColor },
            ]}
          />
        }
      >
        {options.length === 0 ? (
          <Menu.Item disabled title="No options available" testID={`${testID ?? 'select'}-empty`} />
        ) : (
          options.map((o) => (
            <Menu.Item
              key={o.value}
              onPress={() => {
                onSelect(o.value);
                setOpen(false);
              }}
              title={o.label}
              testID={`${testID ?? 'select'}-option-${o.value}`}
              accessibilityLabel={o.label}
            />
          ))
        )}
      </Menu>
      {error ? (
        <Text testID={`${testID ?? 'select'}-error`} style={[type.bodySm, { color: colors.error, marginTop: spacing.xs }]}>
          {error}
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { marginBottom: spacing.md },
  trigger: {
    borderWidth: 1,
    borderRadius: radius.base,
    minHeight: 48,
    justifyContent: 'center',
  },
});

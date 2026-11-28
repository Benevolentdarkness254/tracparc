// Outlined form field with a persistent label and inline error. Focus ring uses
// the brand primary; error text uses the semantic error role. Colors come from
// the resolved theme (useTheme) so dark mode stays correct.
import React, { useState } from 'react';
import { View, Text, TextInput, StyleSheet, type KeyboardTypeOptions } from 'react-native';
import { useTheme } from '../theme/ThemeProvider';
import { radius, spacing, type } from '../theme/tokens';

export interface FormFieldProps {
  label: string;
  value: string;
  onChangeText: (text: string) => void;
  error?: string;
  placeholder?: string;
  keyboardType?: KeyboardTypeOptions;
  secureTextEntry?: boolean;
  autoCapitalize?: 'none' | 'sentences' | 'words' | 'characters';
  multiline?: boolean;
  editable?: boolean;
  required?: boolean;
  testID?: string;
}

export function FormField({
  label,
  value,
  onChangeText,
  error,
  placeholder,
  keyboardType,
  secureTextEntry,
  autoCapitalize = 'none',
  multiline,
  editable = true,
  required,
  testID,
}: FormFieldProps) {
  const { colors } = useTheme();
  const [focused, setFocused] = useState(false);
  const hasError = !!error;

  return (
    <View style={styles.container} testID={testID}>
      <Text style={[type.labelSm, { color: colors.onSurfaceVariant, marginBottom: spacing.xs }]}>
        {label}
        {required ? ` *` : ''}
      </Text>
      <TextInput
        testID={testID ? `${testID}-input` : undefined}
        value={value}
        onChangeText={onChangeText}
        placeholder={placeholder}
        placeholderTextColor={colors.onSurfaceVariant}
        keyboardType={keyboardType}
        secureTextEntry={secureTextEntry}
        autoCapitalize={autoCapitalize}
        multiline={multiline}
        editable={editable}
        onFocus={() => setFocused(true)}
        onBlur={() => setFocused(false)}
        accessibilityLabel={label}
        accessibilityState={{ disabled: !editable }}
        style={[
          styles.input,
          {
            color: colors.onSurface,
            backgroundColor: colors.card,
            borderColor: hasError
              ? colors.error
              : focused
                ? colors.primary
                : colors.outline,
            borderWidth: focused || hasError ? 2 : 1,
            minHeight: multiline ? 88 : 48,
          },
        ]}
      />
      {hasError && (
        <Text testID={testID ? `${testID}-error` : undefined} style={[type.bodySm, { color: colors.error, marginTop: spacing.xs }]}>
          {error}
        </Text>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { width: '100%', marginBottom: spacing.md },
  input: {
    borderRadius: radius.base,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    fontFamily: type.bodyMd.fontFamily,
    fontSize: type.bodyMd.fontSize,
    lineHeight: type.bodyMd.lineHeight,
    textAlignVertical: 'top',
  },
});

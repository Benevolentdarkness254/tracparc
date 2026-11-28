// Status + sync chips, built with Expo's universal components (Host/Row/Text/
// Button). Semantic parcel-status colors come from the resolved theme (light/
// dark variants); sync states reuse the same semantics. Pills only.
import React from 'react';
import { Button as ExpoButton, Host, Row, Text as ExpoText } from '@expo/ui';
import { useTheme } from '../theme/ThemeProvider';
import { radius, spacing, type, type ParcelStatus } from '../theme/tokens';

function Dot({ color }: { color: string }) {
  // A glyph rather than a nested RN View: Host children should stay universal
  // components so the same tree renders as SwiftUI/Compose on device.
  return <ExpoText textStyle={{ color, fontSize: 8 }}>{'●'}</ExpoText>;
}

function PillLabel({ label, color, dot }: { label: string; color: string; dot?: string }) {
  return (
    <Row spacing={spacing.xs + 2} alignment="center">
      {dot ? <Dot color={dot} /> : null}
      <ExpoText
        textStyle={{
          color,
          fontFamily: type.labelSm.fontFamily,
          fontSize: type.labelSm.fontSize,
          fontWeight: '500',
          lineHeight: type.labelSm.lineHeight,
        }}
      >
        {label}
      </ExpoText>
    </Row>
  );
}

export function StatusChip({
  status,
  showDot = true,
  testID,
}: {
  status: ParcelStatus;
  showDot?: boolean;
  testID?: string;
}) {
  const { statusColors } = useTheme();
  const c = statusColors[status];
  return (
    <Host matchContents accessibilityLabel={`Status: ${c.label}`}>
      <Row
        testID={testID}
        spacing={spacing.xs + 2}
        alignment="center"
        style={{
          backgroundColor: c.bg,
          borderRadius: radius.full,
          paddingHorizontal: spacing.sm + 2,
          paddingVertical: spacing.xs,
        }}
      >
        <PillLabel label={c.label} color={c.fg} dot={showDot ? c.fg : undefined} />
      </Row>
    </Host>
  );
}

export type SyncState = 'pending' | 'sent' | 'parked';

const syncLabel: Record<SyncState, string> = {
  pending: 'Saved on device',
  sent: 'Synced',
  parked: 'Needs attention',
};

export function OutboxBadge({
  state,
  count,
  onPress,
  testID,
}: {
  state: SyncState;
  count?: number;
  onPress?: () => void;
  testID?: string;
}) {
  const { syncColors } = useTheme();
  const c = syncColors[state];
  const label = count != null ? `${syncLabel[state]} · ${count}` : syncLabel[state];
  const style = {
    backgroundColor: c.bg,
    borderRadius: radius.full,
    paddingHorizontal: spacing.sm + 2,
    paddingVertical: spacing.xs,
  };
  const content = <PillLabel label={label} color={c.fg} dot={c.fg} />;

  return (
    <Host matchContents accessibilityLabel={label}>
      {onPress ? (
        <ExpoButton testID={testID} variant="text" onPress={onPress} style={style}>
          {content}
        </ExpoButton>
      ) : (
        <Row testID={testID} alignment="center" style={style}>
          {content}
        </Row>
      )}
    </Host>
  );
}

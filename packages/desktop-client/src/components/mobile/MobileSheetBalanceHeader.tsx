import type { ComponentPropsWithoutRef, CSSProperties, ReactNode } from 'react';

import { styles } from '@actual-app/components/styles';
import { Text } from '@actual-app/components/text';
import { theme } from '@actual-app/components/theme';
import { spacing } from '@actual-app/components/tokens';
import { View } from '@actual-app/components/view';

import {
  BalanceWithCarryover,
  OverspendAcceptedIndicator,
  OverspendRolloverIndicator,
} from '#components/budget/BalanceWithCarryover';
import { CellValueText } from '#components/spreadsheet/CellValue';

import { MobileSheetCarryoverIndicator } from './MobileSheetCarryoverIndicator';

type MobileSheetBalanceHeaderProps = {
  label: ReactNode;
} & Pick<
  ComponentPropsWithoutRef<typeof BalanceWithCarryover>,
  | 'carryover'
  | 'overspendRollover'
  | 'overspendAccepted'
  | 'balance'
  | 'goal'
  | 'budgeted'
  | 'longGoal'
  | 'isIncome'
  | 'category'
>;

function MobileSheetOverspendRolloverIndicator({
  style,
  title,
}: {
  style?: CSSProperties;
  title?: string;
}) {
  return (
    <OverspendRolloverIndicator
      title={title}
      style={{
        width: 15,
        height: 15,
        display: 'inline-flex',
        position: 'relative',
        right: undefined,
        ...style,
      }}
    />
  );
}

function MobileSheetOverspendAcceptedIndicator({
  style,
  title,
}: {
  style?: CSSProperties;
  title?: string;
}) {
  return (
    <OverspendAcceptedIndicator
      title={title}
      style={{
        width: 15,
        height: 15,
        display: 'inline-flex',
        position: 'relative',
        right: undefined,
        ...style,
      }}
    />
  );
}

export function MobileSheetBalanceHeader({
  label,
  ...bindings
}: MobileSheetBalanceHeaderProps) {
  return (
    <View
      style={{
        justifyContent: 'center',
        alignItems: 'center',
        padding: `${spacing.xs}px ${spacing.md}px ${spacing.md}px`,
      }}
    >
      <Text
        style={{
          ...styles.smallText,
          color: theme.pageTextLight,
          marginBottom: spacing.xxs,
        }}
      >
        {label}
      </Text>
      <BalanceWithCarryover
        isDisabled
        shouldInlineGoalStatus
        CarryoverIndicator={MobileSheetCarryoverIndicator}
        OverspendRolloverIndicator={MobileSheetOverspendRolloverIndicator}
        OverspendAcceptedIndicator={MobileSheetOverspendAcceptedIndicator}
        {...bindings}
      >
        {props => (
          <CellValueText
            {...props}
            style={{ textAlign: 'center', ...styles.veryLargeText }}
          />
        )}
      </BalanceWithCarryover>
    </View>
  );
}

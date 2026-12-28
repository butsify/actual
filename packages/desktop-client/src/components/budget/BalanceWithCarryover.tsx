// @ts-strict-ignore
import type {
  ComponentPropsWithoutRef,
  ComponentType,
  CSSProperties,
} from 'react';
import { useTranslation } from 'react-i18next';

import { SvgArrowThinRight } from '@actual-app/components/icons/v1';
import { theme } from '@actual-app/components/theme';
import { View } from '@actual-app/components/view';
import type { CategoryEntity } from '@actual-app/core/types/models';
import { css } from '@emotion/css';

import { CellValue, CellValueText } from '#components/spreadsheet/CellValue';
import { useBudgetGoalValues } from '#hooks/useBudgetGoalValues';
import { useFeatureFlag } from '#hooks/useFeatureFlag';
import { useFormat } from '#hooks/useFormat';
import { useSheetValue } from '#hooks/useSheetValue';
import { useSyncedPref } from '#hooks/useSyncedPref';
import type { Binding } from '#spreadsheet';

import { GoalProgressRing } from './GoalProgressRing';
import { GoalStatus } from './GoalStatus';
import { getGoalRingProgress, makeBalanceAmountStyle } from './util';

type CarryoverIndicatorProps = {
  style?: CSSProperties;
  title?: string;
};

export function SvgArrowRightStop({
  width = 10,
  height = 10,
  style,
}: {
  width?: number | string;
  height?: number | string;
  style?: CSSProperties;
}) {
  return (
    <svg
      viewBox="0 0 14 10"
      width={width}
      height={height}
      fill="none"
      stroke="currentColor"
      strokeWidth={1.6}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      style={style}
    >
      <path d="M1 5h8" />
      <path d="M6.5 2L9.5 5l-3 3" />
      <path d="M12.2 1.5v7" />
    </svg>
  );
}

export function SvgCheckSmall({
  width = 9,
  height = 9,
  style,
}: {
  width?: number | string;
  height?: number | string;
  style?: CSSProperties;
}) {
  return (
    <svg
      viewBox="0 0 12 12"
      width={width}
      height={height}
      fill="none"
      stroke="currentColor"
      strokeWidth={1.9}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      style={style}
    >
      <path d="M2 6.5l2.7 2.7L10 3.2" />
    </svg>
  );
}

export function CarryoverIndicator({ style, title }: CarryoverIndicatorProps) {
  return (
    <View
      title={title}
      style={{
        marginLeft: 2,
        position: 'absolute',
        right: '-4px',
        alignSelf: 'center',
        justifyContent: 'center',
        top: 0,
        bottom: 0,
        ...style,
      }}
    >
      <SvgArrowThinRight
        width={style?.width || 7}
        height={style?.height || 7}
        style={style}
      />
    </View>
  );
}

export function OverspendRolloverIndicator({
  style,
  title,
}: CarryoverIndicatorProps) {
  return (
    <View
      title={title}
      style={{
        marginLeft: 2,
        position: 'absolute',
        right: '-8px',
        alignSelf: 'center',
        justifyContent: 'center',
        top: 0,
        bottom: 0,
        ...style,
      }}
    >
      <SvgArrowRightStop
        width={style?.width || 10}
        height={style?.height || 8}
        style={style}
      />
    </View>
  );
}

export function OverspendAcceptedIndicator({
  style,
  title,
}: CarryoverIndicatorProps) {
  return (
    <View
      title={title}
      style={{
        marginLeft: 2,
        position: 'absolute',
        right: '-7px',
        alignSelf: 'center',
        justifyContent: 'center',
        top: 0,
        bottom: 0,
        ...style,
      }}
    >
      <SvgCheckSmall
        width={style?.width || 9}
        height={style?.height || 9}
        style={style}
      />
    </View>
  );
}

type CellValueChildren = ComponentPropsWithoutRef<typeof CellValue>['children'];

type ChildrenWithClassName = (
  props: Parameters<CellValueChildren>[0] & {
    className: string;
  },
  /**
   * How much of the goal is funded, to draw the goal progress ring beside the
   * balance, or null when the balance has no ring: no goal, overspent or
   * already funded.
   */
  ringProgress: number | null,
) => ReturnType<CellValueChildren>;

type BalanceWithCarryoverProps = Omit<
  ComponentPropsWithoutRef<typeof CellValue>,
  'children' | 'binding'
> & {
  children?: ChildrenWithClassName;
  carryover: Binding<'envelope-budget' | 'tracking-budget', 'carryover'>;
  overspendRollover?: Binding<'tracking-budget', 'overspend-rollover'>;
  overspendAccepted?: Binding<'tracking-budget', 'overspend-accepted'>;
  /**
   * Expense category balance binding is `leftover`,
   * while income category balance binding is `sum-amount`.
   */
  balance: Binding<
    'envelope-budget' | 'tracking-budget',
    'leftover' | 'sum-amount'
  >;
  goal: Binding<'envelope-budget' | 'tracking-budget', 'goal'>;
  budgeted: Binding<'envelope-budget' | 'tracking-budget', 'budget'>;
  longGoal: Binding<'envelope-budget' | 'tracking-budget', 'long-goal'>;
  category?: CategoryEntity;
  isDisabled?: boolean;
  /**
   * Only tracking budgets use goals on income categories, so envelope budgets
   * ignore any goal left on one
   */
  isIncome?: boolean;
  shouldInlineGoalStatus?: boolean;
  CarryoverIndicator?: ComponentType<CarryoverIndicatorProps>;
  OverspendRolloverIndicator?: ComponentType<CarryoverIndicatorProps>;
  OverspendAcceptedIndicator?: ComponentType<CarryoverIndicatorProps>;
};

export function BalanceWithCarryover({
  carryover,
  overspendRollover,
  overspendAccepted,
  balance,
  goal,
  budgeted,
  longGoal,
  category,
  isDisabled,
  isIncome,
  shouldInlineGoalStatus,
  CarryoverIndicator: CarryoverIndicatorComponent = CarryoverIndicator,
  OverspendRolloverIndicator:
    OverspendRolloverIndicatorComponent = OverspendRolloverIndicator,
  OverspendAcceptedIndicator:
    OverspendAcceptedIndicatorComponent = OverspendAcceptedIndicator,
  children,
  ...props
}: BalanceWithCarryoverProps) {
  const { t } = useTranslation();
  const carryoverValue = useSheetValue(carryover);
  // Keep hook calls unconditional; reuse `carryover` when tracking-only bindings are omitted.
  const rawOverspendRollover = useSheetValue(
    (overspendRollover ?? carryover) as Binding<
      'envelope-budget' | 'tracking-budget',
      'carryover'
    >,
  );
  const rawOverspendAccepted = useSheetValue(
    (overspendAccepted ?? carryover) as Binding<
      'envelope-budget' | 'tracking-budget',
      'carryover'
    >,
  );
  const overspendRolloverValue = overspendRollover
    ? Boolean(rawOverspendRollover)
    : false;
  const acceptedAmount =
    overspendAccepted && typeof rawOverspendAccepted === 'number'
      ? rawOverspendAccepted
      : null;
  const { goalValue, longGoalValue } = useBudgetGoalValues(
    goal,
    longGoal,
    category,
  );
  const budgetedValue = useSheetValue(budgeted);
  const isGoalTemplatesEnabled = useFeatureFlag('goalTemplatesEnabled');
  const { decimalPlaces } = useFormat().currency;

  const [budgetType = 'envelope'] = useSyncedPref('budgetType');
  const canShowGoal =
    isGoalTemplatesEnabled && !(isIncome && budgetType !== 'tracking');
  // Long goals count the balance towards the goal, others the budgeted amount
  const getHave = (balanceValue: number) =>
    longGoalValue === 1 ? balanceValue : budgetedValue;

  const isOverspendAccepted = (balanceValue: number) =>
    !isIncome &&
    !carryoverValue &&
    !overspendRolloverValue &&
    balanceValue < 0 &&
    acceptedAmount != null &&
    acceptedAmount < 0 &&
    balanceValue >= acceptedAmount;

  const isOneMonthRollover = (balanceValue: number) =>
    !isIncome && !carryoverValue && overspendRolloverValue && balanceValue < 0;

  const isHandledOverspend = (balanceValue: number) =>
    !isIncome &&
    balanceValue < 0 &&
    (Boolean(carryoverValue) ||
      overspendRolloverValue ||
      isOverspendAccepted(balanceValue));

  const getRingProgress = (balanceValue: number) =>
    canShowGoal
      ? getGoalRingProgress(
          balanceValue,
          goalValue,
          getHave(balanceValue),
          decimalPlaces,
        )
      : null;

  const getBalanceAmountStyle = (balanceValue: number) =>
    isHandledOverspend(balanceValue)
      ? { color: theme.warningText }
      : makeBalanceAmountStyle(
          balanceValue,
          canShowGoal ? goalValue : null,
          getHave(balanceValue),
          decimalPlaces,
        );

  const getDefaultClassName = (balanceValue: number) =>
    css({
      ...getBalanceAmountStyle(balanceValue),
      overflow: 'hidden',
      textOverflow: 'ellipsis',
      textAlign: 'right',
      ...(!isDisabled && {
        cursor: 'pointer',
        ':hover': { textDecoration: 'underline' },
      }),
    });

  return (
    <CellValue binding={balance} type="financial" {...props}>
      {({ type, name, value: balanceValue }) => {
        const ringProgress = getRingProgress(balanceValue);
        return (
          <>
            <View
              style={{
                minHeight: 'auto',
                maxWidth: '100%',
                // Let a long amount give way to the ring rather than push it
                // out of the column
                ...(ringProgress != null && !children
                  ? { flexShrink: 1, minWidth: 0 }
                  : { flexShrink: 0 }),
              }}
            >
              {children ? (
                children(
                  {
                    type,
                    name,
                    value: balanceValue,
                    className: getDefaultClassName(balanceValue),
                  },
                  ringProgress,
                )
              ) : (
                <CellValueText
                  type={type}
                  name={name}
                  value={balanceValue}
                  className={getDefaultClassName(balanceValue)}
                />
              )}
            </View>
            {!children && ringProgress != null && (
              // Drawn before the amount, after it in the DOM so the button
              // reads as the amount followed by its status
              <GoalProgressRing
                progress={ringProgress}
                style={{ order: -1, marginRight: 4 }}
              />
            )}

            {carryoverValue && (
              <CarryoverIndicatorComponent
                style={getBalanceAmountStyle(balanceValue)}
              />
            )}
            {isOneMonthRollover(balanceValue) && (
              <OverspendRolloverIndicatorComponent
                style={getBalanceAmountStyle(balanceValue)}
                title={t('Overspending rolls over to next month only')}
              />
            )}
            {isOverspendAccepted(balanceValue) && (
              <OverspendAcceptedIndicatorComponent
                style={getBalanceAmountStyle(balanceValue)}
                title={t('Overspending accepted')}
              />
            )}
            {shouldInlineGoalStatus && canShowGoal && goalValue != null && (
              <>
                <View
                  style={{
                    borderTop: '1px solid ' + theme.tableBorderSeparator,
                    width: '160px',
                    margin: '3px 0px',
                  }}
                />
                <GoalStatus
                  balance={balance}
                  goal={goal}
                  budgeted={budgeted}
                  longGoal={longGoal}
                  category={category}
                />
              </>
            )}
          </>
        );
      }}
    </CellValue>
  );
}

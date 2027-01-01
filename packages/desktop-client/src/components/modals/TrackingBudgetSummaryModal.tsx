import React from 'react';
import { useTranslation } from 'react-i18next';

import { AlignedText } from '@actual-app/components/aligned-text';
import { SpaceBetween } from '@actual-app/components/space-between';
import { styles } from '@actual-app/components/styles';
import { theme } from '@actual-app/components/theme';
import { radius, spacing } from '@actual-app/components/tokens';
import { View } from '@actual-app/components/view';
import { sheetForMonth } from '@actual-app/core/shared/months';
import * as monthUtils from '@actual-app/core/shared/months';

import { ExpenseTotal } from '#components/budget/tracking/budgetsummary/ExpenseTotal';
import { IncomeTotal } from '#components/budget/tracking/budgetsummary/IncomeTotal';
import { Saved } from '#components/budget/tracking/budgetsummary/Saved';
import { useTrackingSheetValue } from '#components/budget/tracking/TrackingBudgetComponents';
import { makeAmountFullStyle } from '#components/budget/util';
import { FinancialText } from '#components/FinancialText';
import { MobileSheet } from '#components/mobile/MobileSheet';
import { PrivacyFilter } from '#components/PrivacyFilter';
import { useFormat } from '#hooks/useFormat';
import { SheetNameProvider } from '#hooks/useSheetName';
import type { Modal as ModalType } from '#modals/modalsSlice';
import { trackingBudget } from '#spreadsheet/bindings';

type TrackingBudgetSummaryModalProps = Extract<
  ModalType,
  { name: 'tracking-budget-summary' }
>['options'];

function SavingsBreakdown() {
  const { t } = useTranslation();
  const format = useFormat();
  const budgetedSaved =
    useTrackingSheetValue(trackingBudget.totalBudgetedSaved) || 0;
  const rawCashflow = useTrackingSheetValue(trackingBudget.totalSaved) || 0;
  const rolloverIn = useTrackingSheetValue(trackingBudget.totalRolloverIn) || 0;
  const rolloverOut =
    useTrackingSheetValue(trackingBudget.totalRolloverOut) || 0;
  const adjustedRaw = useTrackingSheetValue(trackingBudget.totalAdjustedSaved);
  const adjustedSaved =
    typeof adjustedRaw === 'number' ? adjustedRaw : rawCashflow;
  const diff = adjustedSaved - budgetedSaved;

  return (
    <View
      style={{
        marginTop: spacing.lg,
        padding: spacing.md,
        borderRadius: radius.sm,
        borderWidth: 1,
        borderColor: theme.tableBorder,
        backgroundColor: theme.tableBackground,
        gap: 4,
        ...styles.smallText,
      }}
    >
      <AlignedText
        left={t('Bank cashflow:')}
        right={
          <PrivacyFilter>
            <FinancialText style={makeAmountFullStyle(rawCashflow)}>
              {format(rawCashflow, 'financial-with-sign')}
            </FinancialText>
          </PrivacyFilter>
        }
      />
      {rolloverIn !== 0 && (
        <AlignedText
          left={t('From previous month:')}
          right={
            <PrivacyFilter>
              <FinancialText style={makeAmountFullStyle(rolloverIn)}>
                {format(rolloverIn, 'financial-with-sign')}
              </FinancialText>
            </PrivacyFilter>
          }
        />
      )}
      {rolloverOut !== 0 && (
        <AlignedText
          left={t('To next month:')}
          right={
            <PrivacyFilter>
              <FinancialText style={makeAmountFullStyle(-rolloverOut)}>
                {format(-rolloverOut, 'financial-with-sign')}
              </FinancialText>
            </PrivacyFilter>
          }
        />
      )}
      <View
        style={{
          borderTop: '1px solid ' + theme.tableBorder,
          marginTop: 4,
          paddingTop: 4,
          gap: 4,
        }}
      >
        <AlignedText
          left={t('Actual (adjusted):')}
          right={
            <PrivacyFilter>
              <FinancialText
                style={{
                  ...makeAmountFullStyle(adjustedSaved),
                  fontWeight: 600,
                }}
              >
                {format(adjustedSaved, 'financial-with-sign')}
              </FinancialText>
            </PrivacyFilter>
          }
        />
        <AlignedText
          left={t('Difference:')}
          right={
            <PrivacyFilter>
              <FinancialText style={makeAmountFullStyle(diff)}>
                {format(diff, 'financial-with-sign')}
              </FinancialText>
            </PrivacyFilter>
          }
        />
      </View>
    </View>
  );
}

export function TrackingBudgetSummaryModal({
  month,
}: TrackingBudgetSummaryModalProps) {
  const { t } = useTranslation();
  const currentMonth = monthUtils.currentMonth();
  const isCurrentMonth = month === currentMonth;
  return (
    <MobileSheet name="tracking-budget-summary" title={t('Budget Summary')}>
      <View
        style={{ padding: `${spacing.xs}px ${spacing.lg}px ${spacing.lg}px` }}
      >
        <SheetNameProvider name={sheetForMonth(month)}>
          <SpaceBetween
            direction="vertical"
            gap={spacing.sm}
            style={{
              alignSelf: 'center',
              alignItems: 'flex-start',
              backgroundColor: 'transparent',
              borderRadius: radius.sm,
            }}
          >
            <IncomeTotal style={{ ...styles.mediumText }} />
            <ExpenseTotal style={{ ...styles.mediumText }} />
          </SpaceBetween>
          <Saved
            projected={month >= currentMonth}
            isCurrentMonth={isCurrentMonth}
            style={{ ...styles.mediumText, marginTop: spacing.xl }}
          />
          {month <= currentMonth && <SavingsBreakdown />}
        </SheetNameProvider>
      </View>
    </MobileSheet>
  );
}

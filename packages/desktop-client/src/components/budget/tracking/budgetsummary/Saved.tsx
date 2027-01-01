import React from 'react';
import type { CSSProperties } from 'react';
import { Trans, useTranslation } from 'react-i18next';

import { AlignedText } from '@actual-app/components/aligned-text';
import { styles } from '@actual-app/components/styles';
import { Text } from '@actual-app/components/text';
import { theme } from '@actual-app/components/theme';
import { Tooltip } from '@actual-app/components/tooltip';
import { View } from '@actual-app/components/view';
import { css } from '@emotion/css';

import { useTrackingSheetValue } from '#components/budget/tracking/TrackingBudgetComponents';
import { makeAmountFullStyle } from '#components/budget/util';
import { FinancialText } from '#components/FinancialText';
import { PrivacyFilter } from '#components/PrivacyFilter';
import { useFormat } from '#hooks/useFormat';
import { trackingBudget } from '#spreadsheet/bindings';

type SavedProps = {
  projected: boolean;
  isCurrentMonth?: boolean;
  style?: CSSProperties;
};
export function Saved({
  projected,
  isCurrentMonth = false,
  style,
}: SavedProps) {
  const { t } = useTranslation();
  const budgetedSaved =
    useTrackingSheetValue(trackingBudget.totalBudgetedSaved) || 0;
  const rawCashflow = useTrackingSheetValue(trackingBudget.totalSaved) || 0;
  const rolloverIn = useTrackingSheetValue(trackingBudget.totalRolloverIn) || 0;
  const rolloverOut =
    useTrackingSheetValue(trackingBudget.totalRolloverOut) || 0;
  const adjustedRaw = useTrackingSheetValue(trackingBudget.totalAdjustedSaved);
  const adjustedSaved =
    typeof adjustedRaw === 'number' ? adjustedRaw : rawCashflow;
  const format = useFormat();
  const saved = projected ? budgetedSaved : adjustedSaved;
  const isNegative = saved < 0;
  const diff = adjustedSaved - budgetedSaved;
  const hasRolloverAdjustment = rolloverIn !== 0 || rolloverOut !== 0;

  return (
    <View style={{ alignItems: 'center', fontSize: 14, ...style }}>
      {projected ? (
        <Text style={{ color: theme.pageTextLight }}>
          <Trans>Projected savings:</Trans>
        </Text>
      ) : (
        <View style={{ color: theme.pageTextLight }}>
          {isNegative ? t('Overspent:') : t('Saved:')}
        </View>
      )}

      <Tooltip
        style={{ ...styles.tooltip, fontSize: 14, padding: 10 }}
        content={
          <>
            <AlignedText
              left={t('Projected savings:')}
              right={
                <FinancialText style={makeAmountFullStyle(budgetedSaved)}>
                  {format(budgetedSaved, 'financial-with-sign')}
                </FinancialText>
              }
            />
            <AlignedText
              left={t('Actual (adjusted):')}
              right={
                <FinancialText style={makeAmountFullStyle(adjustedSaved)}>
                  {format(adjustedSaved, 'financial-with-sign')}
                </FinancialText>
              }
            />
            <AlignedText
              left={t('Difference:')}
              right={
                <FinancialText style={makeAmountFullStyle(diff)}>
                  {format(diff, 'financial-with-sign')}
                </FinancialText>
              }
            />
            {hasRolloverAdjustment && (
              <View
                style={{
                  borderTop: '1px solid ' + theme.tableBorder,
                  marginTop: 6,
                  paddingTop: 6,
                  gap: 2,
                }}
              >
                <AlignedText
                  left={t('Bank cashflow:')}
                  right={
                    <FinancialText style={makeAmountFullStyle(rawCashflow)}>
                      {format(rawCashflow, 'financial-with-sign')}
                    </FinancialText>
                  }
                />
                {rolloverIn !== 0 && (
                  <AlignedText
                    left={t('From previous month:')}
                    right={
                      <FinancialText style={makeAmountFullStyle(rolloverIn)}>
                        {format(rolloverIn, 'financial-with-sign')}
                      </FinancialText>
                    }
                  />
                )}
                {rolloverOut !== 0 && (
                  <AlignedText
                    left={t('To next month:')}
                    right={
                      <FinancialText style={makeAmountFullStyle(-rolloverOut)}>
                        {format(-rolloverOut, 'financial-with-sign')}
                      </FinancialText>
                    }
                  />
                )}
              </View>
            )}
          </>
        }
        placement="bottom"
        triggerProps={{
          isDisabled: Boolean(projected && !isCurrentMonth),
        }}
      >
        <View style={{ alignItems: 'center' }}>
          <View
            className={css({
              fontSize: 25,
              color: projected
                ? theme.templateNumberUnderFunded
                : isNegative
                  ? theme.budgetNumberNegative
                  : theme.templateNumberFunded,
            })}
          >
            <PrivacyFilter>
              <FinancialText>{format(saved, 'financial')}</FinancialText>
            </PrivacyFilter>
          </View>
          {projected && isCurrentMonth && (
            <View
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                gap: 4,
                fontSize: 12,
                marginTop: 4,
              }}
            >
              <Text style={{ color: theme.pageTextLight }}>
                <Trans>Current:</Trans>
              </Text>
              <PrivacyFilter>
                <FinancialText
                  style={{
                    color:
                      adjustedSaved < 0
                        ? theme.budgetNumberNegative
                        : theme.templateNumberFunded,
                    fontWeight: 600,
                  }}
                >
                  {format(adjustedSaved, 'financial-with-sign')}
                </FinancialText>
              </PrivacyFilter>
            </View>
          )}
        </View>
      </Tooltip>
    </View>
  );
}

import React from 'react';
import { Trans, useTranslation } from 'react-i18next';

import { Text } from '@actual-app/components/text';
import { theme } from '@actual-app/components/theme';
import { View } from '@actual-app/components/view';

import { FinancialText } from '#components/FinancialText';
import { PrivacyFilter } from '#components/PrivacyFilter';
import { useAccountBalances } from '#hooks/useAccountBalances';
import { useBudgetAccountSelection } from '#hooks/useBudgetAccountSelection';
import { useFormat } from '#hooks/useFormat';

type BudgetAccountBalanceProps = {
  month?: string;
  currentMonth?: string;
  compact?: boolean;
};

export function BudgetAccountBalance({
  month,
  currentMonth,
  compact = false,
}: BudgetAccountBalanceProps) {
  if (month && currentMonth && month !== currentMonth) {
    return null;
  }
  return <CurrentBudgetAccountBalance compact={compact} />;
}

function CurrentBudgetAccountBalance({ compact }: { compact: boolean }) {
  const { t } = useTranslation();
  const format = useFormat();
  const { selectedAccountIds } = useBudgetAccountSelection();
  const balances = useAccountBalances(selectedAccountIds);
  const isBalanceReady =
    selectedAccountIds.length > 0 &&
    selectedAccountIds.every(id => typeof balances[id] === 'number');
  const balance = isBalanceReady
    ? selectedAccountIds.reduce((total, id) => total + (balances[id] ?? 0), 0)
    : null;
  const amount =
    selectedAccountIds.length === 0 ? (
      compact ? (
        '—'
      ) : (
        <Trans>No accounts selected</Trans>
      )
    ) : balance == null ? (
      compact ? (
        '…'
      ) : (
        <Trans>Loading account balances…</Trans>
      )
    ) : (
      <PrivacyFilter activationFilters={[true]}>
        {format(balance, 'financial')}
      </PrivacyFilter>
    );

  if (compact) {
    return (
      <View
        title={t('Account balance')}
        style={{
          alignItems: 'center',
          justifyContent: 'center',
          // oxlint-disable-next-line actual/theme-token-roles
          backgroundColor: theme.mobileHeaderTextHover,
          borderRadius: 8,
          padding: '4px 6px',
          marginRight: 2,
          flexShrink: 0,
        }}
      >
        <FinancialText
          aria-label={t('Account balance')}
          style={{ fontSize: 12, whiteSpace: 'nowrap' }}
        >
          {amount}
        </FinancialText>
      </View>
    );
  }

  return (
    <View
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        flexWrap: 'wrap',
        gap: 12,
        padding: '7px 15px',
        borderTop: '1px solid ' + theme.tableBorder,
      }}
    >
      <Text style={{ color: theme.pageTextLight }}>
        <Trans>Account balance</Trans>
      </Text>
      <FinancialText>{amount}</FinancialText>
    </View>
  );
}

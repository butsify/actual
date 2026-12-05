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
};

export function BudgetAccountBalance({
  month,
  currentMonth,
}: BudgetAccountBalanceProps) {
  if (month && currentMonth && month !== currentMonth) {
    return null;
  }
  return <CurrentBudgetAccountBalance />;
}

function CurrentBudgetAccountBalance() {
  const { t } = useTranslation();
  const format = useFormat();
  const { availableAccounts, selectedAccountIds } = useBudgetAccountSelection();
  const selectedAccountNames = availableAccounts
    .filter(account => selectedAccountIds.includes(account.id))
    .map(account => account.name)
    .join(', ');
  const balances = useAccountBalances(selectedAccountIds);
  const isBalanceReady =
    selectedAccountIds.length > 0 &&
    selectedAccountIds.every(id => typeof balances[id] === 'number');
  const balance = isBalanceReady
    ? selectedAccountIds.reduce((total, id) => total + (balances[id] ?? 0), 0)
    : null;
  // Pass t so the React Compiler updates memoized translations on language changes.
  const amount =
    selectedAccountIds.length === 0 ? (
      <Trans t={t}>No accounts selected</Trans>
    ) : balance == null ? (
      <Trans t={t}>Loading account balances…</Trans>
    ) : (
      <PrivacyFilter activationFilters={[true]}>
        {format(balance, 'financial')}
      </PrivacyFilter>
    );

  return (
    <View
      role="group"
      aria-label={t('Current account balance')}
      aria-busy={selectedAccountIds.length > 0 && balance == null}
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
      <Text title={selectedAccountNames} style={{ color: theme.pageTextLight }}>
        <Trans t={t}>Current account balance</Trans>
      </Text>
      <FinancialText style={{ fontWeight: 500 }}>{amount}</FinancialText>
    </View>
  );
}

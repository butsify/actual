import React from 'react';
import { Trans, useTranslation } from 'react-i18next';

import { Button } from '@actual-app/components/button';
import { Text } from '@actual-app/components/text';
import { View } from '@actual-app/components/view';
import type { AccountEntity } from '@actual-app/core/types/models';

import { LabeledCheckbox } from '#components/forms/LabeledCheckbox';
import { useBudgetAccountSelection } from '#hooks/useBudgetAccountSelection';

import { SettingsRow } from './SettingsRow';

export function BudgetAccountBalanceSettings() {
  const { t } = useTranslation();
  const { availableAccounts, selectedAccountIds, setSelectedAccountIds } =
    useBudgetAccountSelection();
  const onBudgetAccounts = availableAccounts.filter(
    account => !account.offbudget,
  );
  const offBudgetAccounts = availableAccounts.filter(
    account => account.offbudget,
  );

  function updateSelection(accountId: string, checked: boolean) {
    setSelectedAccountIds(previous =>
      checked
        ? [...previous, accountId]
        : previous.filter(id => id !== accountId),
    );
  }

  // Pass t so the React Compiler updates memoized translations on language changes.
  return (
    <SettingsRow
      title={t('Budget account balance')}
      description={
        <Trans t={t}>
          Choose which accounts are included in the balance shown on the budget
          page.
        </Trans>
      }
    >
      <View style={{ gap: 8 }}>
        <View style={{ flexDirection: 'row', gap: 12 }}>
          <Button
            variant="bare"
            onPress={() =>
              setSelectedAccountIds(
                availableAccounts.map(account => account.id),
              )
            }
          >
            <Trans t={t}>Select all</Trans>
          </Button>
          <Button variant="bare" onPress={() => setSelectedAccountIds([])}>
            <Trans t={t}>Clear</Trans>
          </Button>
        </View>
        {onBudgetAccounts.length > 0 && (
          <AccountGroup
            label={t('On budget')}
            accounts={onBudgetAccounts}
            selectedAccountIds={selectedAccountIds}
            onSelectionChange={updateSelection}
          />
        )}
        {offBudgetAccounts.length > 0 && (
          <AccountGroup
            label={t('Off budget')}
            accounts={offBudgetAccounts}
            selectedAccountIds={selectedAccountIds}
            onSelectionChange={updateSelection}
          />
        )}
        {availableAccounts.length === 0 && (
          <Text>
            <Trans t={t}>No active accounts available.</Trans>
          </Text>
        )}
      </View>
    </SettingsRow>
  );
}

type AccountGroupProps = {
  label: string;
  accounts: AccountEntity[];
  selectedAccountIds: string[];
  onSelectionChange: (accountId: string, checked: boolean) => void;
};

function AccountGroup({
  label,
  accounts,
  selectedAccountIds,
  onSelectionChange,
}: AccountGroupProps) {
  return (
    <View style={{ gap: 4 }}>
      <Text style={{ fontWeight: 'bold' }}>{label}</Text>
      {accounts.map(account => (
        <LabeledCheckbox
          key={account.id}
          id={`budget-account-balance-setting-${account.id}`}
          checked={selectedAccountIds.includes(account.id)}
          onChange={event =>
            onSelectionChange(account.id, event.currentTarget.checked)
          }
        >
          {account.name}
        </LabeledCheckbox>
      ))}
    </View>
  );
}

import React, { useMemo, useRef, useState } from 'react';
import { Trans, useTranslation } from 'react-i18next';

import { Button } from '@actual-app/components/button';
import { SvgCog } from '@actual-app/components/icons/v1';
import { Popover } from '@actual-app/components/popover';
import { Text } from '@actual-app/components/text';
import { theme } from '@actual-app/components/theme';
import { View } from '@actual-app/components/view';
import type { AccountEntity } from '@actual-app/core/types/models';

import { FinancialText } from '#components/FinancialText';
import { LabeledCheckbox } from '#components/forms/LabeledCheckbox';
import { PrivacyFilter } from '#components/PrivacyFilter';
import { useAccountBalances } from '#hooks/useAccountBalances';
import { useAccounts } from '#hooks/useAccounts';
import { useFormat } from '#hooks/useFormat';
import { useSyncedPref } from '#hooks/useSyncedPref';

function parseAccountIds(value?: string): string[] | null {
  if (!value) {
    return null;
  }

  try {
    const parsed: unknown = JSON.parse(value);
    return Array.isArray(parsed)
      ? parsed.filter((id): id is string => typeof id === 'string')
      : null;
  } catch {
    return null;
  }
}

type BudgetAccountBalanceProps = {
  month: string;
  currentMonth: string;
};

export function BudgetAccountBalance({
  month,
  currentMonth,
}: BudgetAccountBalanceProps) {
  if (month !== currentMonth) {
    return null;
  }
  return <CurrentBudgetAccountBalance />;
}

function CurrentBudgetAccountBalance() {
  const { t } = useTranslation();
  const format = useFormat();
  const { data: accounts = [] } = useAccounts();
  const [accountIdsPref, setAccountIdsPref] = useSyncedPref(
    'budget-account-balance-accounts',
  );
  const [isOpen, setIsOpen] = useState(false);
  const triggerRef = useRef<HTMLButtonElement>(null);

  const availableAccounts = useMemo(
    () => accounts.filter(account => !account.closed),
    [accounts],
  );
  const availableAccountIds = useMemo(
    () => new Set(availableAccounts.map(account => account.id)),
    [availableAccounts],
  );
  const selectedAccountIds = useMemo(() => {
    const savedIds = parseAccountIds(accountIdsPref);
    const initialIds =
      savedIds ??
      availableAccounts
        .filter(account => !account.offbudget)
        .map(account => account.id);
    return initialIds.filter(id => availableAccountIds.has(id));
  }, [accountIdsPref, availableAccounts, availableAccountIds]);
  const balances = useAccountBalances(selectedAccountIds);
  const isBalanceReady =
    selectedAccountIds.length > 0 &&
    selectedAccountIds.every(id => typeof balances[id] === 'number');
  const balance = isBalanceReady
    ? selectedAccountIds.reduce((total, id) => total + (balances[id] ?? 0), 0)
    : null;

  function updateSelection(accountId: string, checked: boolean) {
    const nextIds = checked
      ? [...selectedAccountIds, accountId]
      : selectedAccountIds.filter(id => id !== accountId);
    setAccountIdsPref(JSON.stringify(nextIds));
  }

  function selectAll() {
    setAccountIdsPref(
      JSON.stringify(availableAccounts.map(account => account.id)),
    );
  }

  function clearSelection() {
    setAccountIdsPref(JSON.stringify([]));
  }

  if (availableAccounts.length === 0) {
    return null;
  }

  const onBudgetAccounts = availableAccounts.filter(
    account => !account.offbudget,
  );
  const offBudgetAccounts = availableAccounts.filter(
    account => account.offbudget,
  );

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
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
        <FinancialText>
          {selectedAccountIds.length === 0 ? (
            <Trans>No accounts selected</Trans>
          ) : balance == null ? (
            <Trans>Loading account balances…</Trans>
          ) : (
            <PrivacyFilter activationFilters={[true]}>
              {format(balance, 'financial')}
            </PrivacyFilter>
          )}
        </FinancialText>
        <Button
          ref={triggerRef}
          variant="bare"
          aria-label={t('Choose accounts for the budget account balance')}
          onPress={() => setIsOpen(true)}
          style={{ color: theme.pageTextLight, padding: 4 }}
        >
          <SvgCog width={16} height={16} />
        </Button>
        <Popover
          triggerRef={triggerRef}
          isOpen={isOpen}
          onOpenChange={setIsOpen}
        >
          <View
            style={{
              width: 280,
              maxWidth: 'calc(100vw - 32px)',
              maxHeight: '60vh',
              overflowY: 'auto',
              padding: 12,
            }}
          >
            <View
              style={{
                flexDirection: 'row',
                justifyContent: 'space-between',
                marginBottom: 8,
              }}
            >
              <Button variant="bare" onPress={selectAll}>
                <Trans>Select all</Trans>
              </Button>
              <Button variant="bare" onPress={clearSelection}>
                <Trans>Clear</Trans>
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
          </View>
        </Popover>
      </View>
    </View>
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
    <View style={{ marginTop: 8 }}>
      <Text style={{ fontWeight: 'bold', marginBottom: 4 }}>{label}</Text>
      {accounts.map(account => (
        <LabeledCheckbox
          key={account.id}
          id={`budget-account-balance-${account.id}`}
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

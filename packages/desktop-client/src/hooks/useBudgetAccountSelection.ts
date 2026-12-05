import { useCallback, useMemo } from 'react';
import type { SetStateAction } from 'react';

import type { AccountEntity } from '@actual-app/core/types/models';

import { saveAccountBalanceSelection } from '#prefs/prefsSlice';
import { useDispatch, useSelector, useStore } from '#redux';

import { useAccounts } from './useAccounts';
function parseAccountIds(value?: string): string[] | null {
  if (!value) {
    return null;
  }

  try {
    const parsed: unknown = JSON.parse(value);
    return Array.isArray(parsed)
      ? parsed.filter((id): id is string => typeof id === 'string')
      : null;
  } catch (error) {
    console.error('Unable to read the budget account selection:', error);
    return null;
  }
}

function getSelectedAccountIds(
  value: string | undefined,
  accounts: AccountEntity[],
) {
  const initialIds =
    parseAccountIds(value) ??
    accounts.filter(account => !account.offbudget).map(account => account.id);
  const availableIds = new Set(accounts.map(account => account.id));
  return [...new Set(initialIds.filter(id => availableIds.has(id)))];
}

export function useBudgetAccountSelection() {
  const { data: accounts = [] } = useAccounts();
  const dispatch = useDispatch();
  const store = useStore();
  const accountIdsPref = useSelector(
    state =>
      state.prefs.pendingAccountBalanceSelection?.value ??
      state.prefs.synced['budget-account-balance-accounts'],
  );
  const availableAccounts = useMemo(
    () => accounts.filter(account => !account.closed),
    [accounts],
  );
  const selectedAccountIds = useMemo(
    () => getSelectedAccountIds(accountIdsPref, availableAccounts),
    [accountIdsPref, availableAccounts],
  );
  const setSelectedAccountIds = useCallback(
    (update: SetStateAction<string[]>) => {
      const { prefs } = store.getState();
      const currentIds = getSelectedAccountIds(
        prefs.pendingAccountBalanceSelection?.value ??
          prefs.synced['budget-account-balance-accounts'],
        availableAccounts,
      );
      const accountIds =
        typeof update === 'function' ? update(currentIds) : update;
      void dispatch(
        saveAccountBalanceSelection({
          budgetId: prefs.local.id,
          value: JSON.stringify(accountIds),
        }),
      );
    },
    [dispatch, store, availableAccounts],
  );

  return { availableAccounts, selectedAccountIds, setSelectedAccountIds };
}

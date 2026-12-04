import { useCallback, useMemo } from 'react';

import { useAccounts } from './useAccounts';
import { useSyncedPref } from './useSyncedPref';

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

export function useBudgetAccountSelection() {
  const { data: accounts = [] } = useAccounts();
  const [accountIdsPref, setAccountIdsPref] = useSyncedPref(
    'budget-account-balance-accounts',
  );
  const availableAccounts = useMemo(
    () => accounts.filter(account => !account.closed),
    [accounts],
  );
  const selectedAccountIds = useMemo(() => {
    const savedIds = parseAccountIds(accountIdsPref);
    const initialIds =
      savedIds ??
      availableAccounts
        .filter(account => !account.offbudget)
        .map(account => account.id);
    const availableIds = new Set(availableAccounts.map(account => account.id));
    return [...new Set(initialIds.filter(id => availableIds.has(id)))];
  }, [accountIdsPref, availableAccounts]);
  const setSelectedAccountIds = useCallback(
    (accountIds: string[]) => setAccountIdsPref(JSON.stringify(accountIds)),
    [setAccountIdsPref],
  );

  return { availableAccounts, selectedAccountIds, setSelectedAccountIds };
}

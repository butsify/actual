import { useCallback, useMemo } from 'react';

import {
  budgetTransfersPrefKey,
  parseTrackingBudgetTransfers,
} from '@actual-app/core/shared/tracking-transfers';
import type { TrackingBudgetTransfer } from '@actual-app/core/shared/tracking-transfers';

import { useSyncedPref } from './useSyncedPref';

export function useTrackingBudgetTransfers(month: string): {
  transfers: TrackingBudgetTransfer[];
  getCategoryTransfers: (categoryId: string) => TrackingBudgetTransfer[];
  getCategoryDelta: (categoryId: string) => number;
} {
  const [raw] = useSyncedPref(budgetTransfersPrefKey(month));

  const transfers = useMemo(() => parseTrackingBudgetTransfers(raw), [raw]);

  const getCategoryTransfers = useCallback(
    (categoryId: string) =>
      transfers.filter(
        transfer => transfer.from === categoryId || transfer.to === categoryId,
      ),
    [transfers],
  );

  const getCategoryDelta = useCallback(
    (categoryId: string) =>
      transfers.reduce((sum, transfer) => {
        if (transfer.to === categoryId) {
          return sum + transfer.amount;
        }
        if (transfer.from === categoryId) {
          return sum - transfer.amount;
        }
        return sum;
      }, 0),
    [transfers],
  );

  return { transfers, getCategoryTransfers, getCategoryDelta };
}

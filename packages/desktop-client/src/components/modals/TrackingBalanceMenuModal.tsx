import { Trans } from 'react-i18next';

import { useBalanceMenu } from '#components/budget/tracking/BalanceMenu';
import { MobileSheet } from '#components/mobile/MobileSheet';
import { MobileSheetBalanceHeader } from '#components/mobile/MobileSheetBalanceHeader';
import { MobileSheetMenuRows } from '#components/mobile/MobileSheetMenuRows';
import { MobileSheetSection } from '#components/mobile/MobileSheetSection';
import { useCategory } from '#hooks/useCategory';
import type { Modal as ModalType } from '#modals/modalsSlice';
import { trackingBudget } from '#spreadsheet/bindings';

type TrackingBalanceMenuModalProps = Omit<
  Extract<ModalType, { name: 'tracking-balance-menu' }>['options'],
  'month'
>;

export function TrackingBalanceMenuModal({
  categoryId,
  onCarryover,
  onOverspendRollover,
  onAcceptOverspending,
  onTransfer,
  onCover,
  onManageTransfers,
  transferCount,
}: TrackingBalanceMenuModalProps) {
  const { data: category } = useCategory(categoryId);
  const { items, onMenuSelect } = useBalanceMenu({
    categoryId,
    onCarryover,
    onOverspendRollover,
    onAcceptOverspending,
    onTransfer,
    onCover,
    onManageTransfers,
    transferCount,
  });

  if (!category) {
    return null;
  }

  return (
    <MobileSheet name="tracking-balance-menu" title={category.name}>
      {({ close }) => (
        <>
          <MobileSheetBalanceHeader
            label={<Trans>Balance</Trans>}
            carryover={trackingBudget.catCarryover(categoryId)}
            overspendRollover={trackingBudget.catOverspendRollover(categoryId)}
            overspendAccepted={trackingBudget.catOverspendAccepted(categoryId)}
            balance={trackingBudget.catBalance(categoryId)}
            goal={trackingBudget.catGoal(categoryId)}
            budgeted={trackingBudget.catBudgeted(categoryId)}
            longGoal={trackingBudget.catLongGoal(categoryId)}
            category={category}
          />
          <MobileSheetSection>
            <MobileSheetMenuRows
              items={items}
              onSelect={itemName => {
                onMenuSelect(itemName);
                if (
                  itemName !== 'transfer' &&
                  itemName !== 'cover' &&
                  itemName !== 'manage-transfers'
                ) {
                  close();
                }
              }}
            />
          </MobileSheetSection>
        </>
      )}
    </MobileSheet>
  );
}

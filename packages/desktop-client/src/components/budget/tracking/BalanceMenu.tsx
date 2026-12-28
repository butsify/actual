import React from 'react';
import type { ComponentPropsWithoutRef } from 'react';
import { useTranslation } from 'react-i18next';

import { Menu } from '@actual-app/components/menu';
import type { MenuItemObject } from '@actual-app/components/menu';

import { trackingBudget } from '#spreadsheet/bindings';

import { useTrackingSheetValue } from './TrackingBudgetComponents';

export type BalanceMenuActions = {
  categoryId: string;
  onCarryover: (carryover: boolean) => void;
  onOverspendRollover?: (flag: boolean) => void;
  onAcceptOverspending?: (amount: number | null) => void;
  onTransfer?: () => void;
  onCover?: () => void;
  onManageTransfers?: () => void;
  transferCount?: number;
};

export function useBalanceMenu({
  categoryId,
  onCarryover,
  onOverspendRollover,
  onAcceptOverspending,
  onTransfer,
  onCover,
  onManageTransfers,
  transferCount = 0,
}: BalanceMenuActions) {
  const { t } = useTranslation();
  const carryover = Boolean(
    useTrackingSheetValue(trackingBudget.catCarryover(categoryId)),
  );
  const overspendRollover = Boolean(
    useTrackingSheetValue(trackingBudget.catOverspendRollover(categoryId)),
  );
  const acceptedRaw = useTrackingSheetValue(
    trackingBudget.catOverspendAccepted(categoryId),
  );
  const balance =
    useTrackingSheetValue(trackingBudget.catBalance(categoryId)) ?? 0;

  const isOverspent = balance < 0;
  const acceptedAmount =
    typeof acceptedRaw === 'number' && acceptedRaw < 0 ? acceptedRaw : null;
  const isAccepted =
    isOverspent && acceptedAmount != null && balance >= acceptedAmount;

  const onMenuSelect = (name: string) => {
    switch (name) {
      case 'carryover':
        onCarryover?.(!carryover);
        break;
      case 'overspend-rollover':
        onOverspendRollover?.(!overspendRollover);
        break;
      case 'accept-overspending':
        onAcceptOverspending?.(isAccepted ? null : balance);
        break;
      case 'transfer':
        onTransfer?.();
        break;
      case 'cover':
        onCover?.();
        break;
      case 'manage-transfers':
        onManageTransfers?.();
        break;
      default:
        throw new Error(`Unrecognized menu option: ${String(name)}`);
    }
  };

  let items: MenuItemObject<string>[];
  if (overspendRollover) {
    items = [
      {
        name: 'overspend-rollover',
        text: t('Remove overspending rollover'),
      },
    ];
  } else if (carryover) {
    items = [
      {
        name: 'carryover',
        text: t('Remove permanent rollover'),
      },
    ];
  } else if (isOverspent) {
    items = [
      ...(onCover
        ? [
            {
              name: 'cover',
              text: t('Cover from another category'),
            },
          ]
        : []),
      {
        name: 'overspend-rollover',
        text: t('Roll over overspending to next month'),
      },
      {
        name: 'accept-overspending',
        text: isAccepted
          ? t('Undo accepted overspending')
          : t('Accept overspending'),
      },
      {
        name: 'carryover',
        text: t('Enable permanent rollover'),
      },
    ];
  } else {
    items = [
      ...(balance > 0 && onTransfer
        ? [
            {
              name: 'transfer',
              text: t('Transfer to another category'),
            },
          ]
        : []),
      {
        name: 'carryover',
        text: t('Enable permanent rollover'),
      },
    ];
  }

  if (transferCount > 0 && onManageTransfers) {
    items.push({
      name: 'manage-transfers',
      text: t('Budget transfers ({{count}})', { count: transferCount }),
    });
  }

  return { items, onMenuSelect };
}

type BalanceMenuProps = Omit<
  ComponentPropsWithoutRef<typeof Menu>,
  'onMenuSelect' | 'items'
> &
  BalanceMenuActions;

export function BalanceMenu({
  categoryId,
  onCarryover,
  onOverspendRollover,
  onAcceptOverspending,
  onTransfer,
  onCover,
  onManageTransfers,
  transferCount,
  ...props
}: BalanceMenuProps) {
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

  return <Menu {...props} onMenuSelect={onMenuSelect} items={items} />;
}

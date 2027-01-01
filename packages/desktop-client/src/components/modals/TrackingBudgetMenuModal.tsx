import { useBudgetMenu } from '#components/budget/tracking/BudgetMenu';
import { useTrackingSheetValue } from '#components/budget/tracking/TrackingBudgetComponents';
import { BudgetMenuSheet } from '#components/mobile/budget/BudgetMenuSheet';
import type { Modal as ModalType } from '#modals/modalsSlice';
import { trackingBudget } from '#spreadsheet/bindings';

type TrackingBudgetMenuModalProps = Extract<
  ModalType,
  { name: 'tracking-budget-menu' }
>['options'];

export function TrackingBudgetMenuModal({
  categoryId,
  month,
  onUpdateBudget,
  onCopyLastMonthAverage,
  onSetMonthsAverage,
  onApplyBudgetTemplate,
  onCopyUntilYearEnd,
  onEditNotes,
}: TrackingBudgetMenuModalProps) {
  const budgeted = useTrackingSheetValue(
    trackingBudget.catBudgeted(categoryId),
  );
  const rolloverCover =
    useTrackingSheetValue(
      trackingBudget.catOverspendRolloverCover(categoryId),
    ) ?? 0;
  const budgetTransfer =
    useTrackingSheetValue(trackingBudget.catBudgetTransfer(categoryId)) ?? 0;
  const carryoverIn =
    useTrackingSheetValue(trackingBudget.catCarryoverIn(categoryId)) ?? 0;
  const { items, onMenuSelect } = useBudgetMenu({
    onCopyLastMonthAverage,
    onSetMonthsAverage,
    onApplyBudgetTemplate,
    onCopyUntilYearEnd,
  });

  return (
    <BudgetMenuSheet
      name="tracking-budget-menu"
      categoryId={categoryId}
      month={month}
      budgeted={budgeted ?? 0}
      rolloverCover={rolloverCover}
      budgetTransfer={budgetTransfer}
      carryoverIn={carryoverIn}
      items={items}
      onMenuSelect={onMenuSelect}
      onUpdateBudget={onUpdateBudget}
      onEditNotes={onEditNotes}
    />
  );
}

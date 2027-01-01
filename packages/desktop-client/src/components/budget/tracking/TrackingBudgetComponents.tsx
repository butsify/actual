// @ts-strict-ignore
import React, { memo, useRef, useState } from 'react';
import type { ComponentProps, CSSProperties } from 'react';
import { Trans, useTranslation } from 'react-i18next';

import { Button } from '@actual-app/components/button';
import { SvgCheveronDown } from '@actual-app/components/icons/v1';
import {
  SvgArrowsSynchronize,
  SvgCalendar3,
} from '@actual-app/components/icons/v2';
import { Popover } from '@actual-app/components/popover';
import { styles } from '@actual-app/components/styles';
import { Text } from '@actual-app/components/text';
import { theme } from '@actual-app/components/theme';
import { View } from '@actual-app/components/view';
import * as monthUtils from '@actual-app/core/shared/months';
import { css } from '@emotion/css';
import { t } from 'i18next';

import type {
  CategoryGroupMonthProps,
  CategoryMonthProps,
} from '#components/budget';
import { BalanceWithCarryover } from '#components/budget/BalanceWithCarryover';
import { GoalStatus } from '#components/budget/GoalStatus';
import { makeAmountGrey } from '#components/budget/util';
import { NotesButton } from '#components/NotesButton';
import { CellValue, CellValueText } from '#components/spreadsheet/CellValue';
import { Field, SheetCell } from '#components/table';
import type { SheetCellProps } from '#components/table';
import { useCategoriesById } from '#hooks/useCategories';
import { useCategoryScheduleGoalTemplateIndicator } from '#hooks/useCategoryScheduleGoalTemplateIndicator';
import { useFeatureFlag } from '#hooks/useFeatureFlag';
import { useFormat } from '#hooks/useFormat';
import { useNavigate } from '#hooks/useNavigate';
import { useSheetValue } from '#hooks/useSheetValue';
import { useTrackingBudgetTransfers } from '#hooks/useTrackingBudgetTransfers';
import { useUndo } from '#hooks/useUndo';
import { pushModal } from '#modals/modalsSlice';
import { useDispatch } from '#redux';
import type { Binding, SheetFields } from '#spreadsheet';
import { trackingBudget } from '#spreadsheet/bindings';

import { BalanceMenu } from './BalanceMenu';
import { BudgetMenu } from './BudgetMenu';

export const useTrackingSheetValue = <
  FieldName extends SheetFields<'tracking-budget'>,
>(
  binding: Binding<'tracking-budget', FieldName>,
) => {
  return useSheetValue(binding);
};

const TrackingCellValue = <FieldName extends SheetFields<'tracking-budget'>>(
  props: ComponentProps<typeof CellValue<'tracking-budget', FieldName>>,
) => {
  return <CellValue {...props} />;
};

const TrackingSheetCell = <FieldName extends SheetFields<'tracking-budget'>>(
  props: SheetCellProps<'tracking-budget', FieldName>,
) => {
  return <SheetCell {...props} />;
};

const headerLabelStyle: CSSProperties = {
  flex: 1,
  padding: '0 5px',
  textAlign: 'right',
};

const cellStyle: CSSProperties = {
  color: theme.tableHeaderText,
  fontWeight: 600,
};

export const BudgetTotalsMonth = memo(function BudgetTotalsMonth() {
  return (
    <View
      style={{
        flex: 1,
        flexDirection: 'row',
        marginRight: styles.monthRightPadding,
        paddingTop: 10,
        paddingBottom: 10,
      }}
    >
      <View style={headerLabelStyle}>
        <Text style={{ color: theme.tableHeaderText }}>
          <Trans>Budgeted</Trans>
        </Text>
        <TrackingCellValue
          binding={trackingBudget.totalBudgetedExpense}
          type="financial"
        >
          {props => <CellValueText {...props} style={cellStyle} />}
        </TrackingCellValue>
      </View>
      <View style={headerLabelStyle}>
        <Text style={{ color: theme.tableHeaderText }}>
          <Trans>Spent</Trans>
        </Text>
        <TrackingCellValue binding={trackingBudget.totalSpent} type="financial">
          {props => <CellValueText {...props} style={cellStyle} />}
        </TrackingCellValue>
      </View>
      <View style={headerLabelStyle}>
        <Text style={{ color: theme.tableHeaderText }}>
          <Trans>Balance</Trans>
        </Text>
        <TrackingCellValue
          binding={trackingBudget.totalLeftover}
          type="financial"
        >
          {props => <CellValueText {...props} style={cellStyle} />}
        </TrackingCellValue>
      </View>
    </View>
  );
});

export function IncomeHeaderMonth() {
  return (
    <View
      style={{
        flexDirection: 'row',
        marginRight: styles.monthRightPadding,
        paddingBottom: 5,
      }}
    >
      <View style={headerLabelStyle}>
        <Text style={{ color: theme.tableHeaderText }}>
          <Trans>Budgeted</Trans>
        </Text>
      </View>
      <View style={headerLabelStyle}>
        <Text style={{ color: theme.tableHeaderText }}>
          <Trans>Received</Trans>
        </Text>
      </View>
    </View>
  );
}

export const GroupMonth = memo(function GroupMonth({
  month,
  group,
}: CategoryGroupMonthProps) {
  const { id } = group;

  return (
    <View
      style={{
        flex: 1,
        flexDirection: 'row',
        backgroundColor: monthUtils.isCurrentMonth(month)
          ? theme.budgetHeaderCurrentMonth
          : theme.budgetHeaderOtherMonth,
      }}
    >
      <TrackingSheetCell
        name="budgeted"
        width="flex"
        textAlign="right"
        style={{ fontWeight: 600, ...styles.tnum }}
        valueProps={{
          binding: trackingBudget.groupBudgeted(id),
          type: 'financial',
        }}
      />
      <TrackingSheetCell
        name="spent"
        width="flex"
        textAlign="right"
        style={{ fontWeight: 600, ...styles.tnum }}
        valueProps={{
          binding: trackingBudget.groupSumAmount(id),
          type: 'financial',
        }}
      />
      {!group.is_income && (
        <TrackingSheetCell
          name="balance"
          width="flex"
          textAlign="right"
          style={{
            fontWeight: 600,
            paddingRight: styles.monthRightPadding,
            ...styles.tnum,
          }}
          valueProps={{
            binding: trackingBudget.groupBalance(id),
            type: 'financial',
          }}
        />
      )}
    </View>
  );
});

export const CategoryMonth = memo(function CategoryMonth({
  month,
  category,
  editing,
  onEdit,
  onBudgetAction,
  onShowActivity,
}: CategoryMonthProps) {
  const [menuOpen, setMenuOpen] = useState(false);
  const triggerRef = useRef(null);
  const format = useFormat();

  const [balanceMenuOpen, setBalanceMenuOpen] = useState(false);
  const triggerBalanceMenuRef = useRef(null);

  const onMenuAction = (...args: Parameters<typeof onBudgetAction>) => {
    onBudgetAction(...args);
    setBalanceMenuOpen(false);
    setMenuOpen(false);
  };

  const { showUndoNotification } = useUndo();

  const navigate = useNavigate();

  const { schedule, scheduleStatus, isScheduleRecurring, description } =
    useCategoryScheduleGoalTemplateIndicator({
      category,
      month,
    });

  const showScheduleIndicator = schedule && scheduleStatus;

  const { t: translate } = useTranslation();
  const dispatch = useDispatch();
  const { data: { list: categoriesById = {} } = {} } = useCategoriesById();
  const { getCategoryTransfers } = useTrackingBudgetTransfers(month);
  const isGoalTemplatesEnabled = useFeatureFlag('goalTemplatesEnabled');
  const goal = useTrackingSheetValue(trackingBudget.catGoal(category.id));
  const baseBudget =
    useTrackingSheetValue(trackingBudget.catBudgeted(category.id)) ?? 0;
  const rolloverCover =
    useTrackingSheetValue(
      trackingBudget.catOverspendRolloverCover(category.id),
    ) ?? 0;
  const budgetTransfer =
    useTrackingSheetValue(trackingBudget.catBudgetTransfer(category.id)) ?? 0;
  const carryoverIn =
    useTrackingSheetValue(trackingBudget.catCarryoverIn(category.id)) ?? 0;
  const catTransfers = category.is_income
    ? []
    : getCategoryTransfers(category.id);
  const hasRolloverCover = !category.is_income && rolloverCover > 0;
  const hasBudgetTransfer = !category.is_income && budgetTransfer !== 0;
  const hasCarryoverIn = !category.is_income && carryoverIn !== 0;
  const effectiveBudget = category.is_income
    ? baseBudget
    : baseBudget + rolloverCover + budgetTransfer;

  let budgetBreakdownTooltip: string | undefined;
  if (hasRolloverCover || hasBudgetTransfer || hasCarryoverIn) {
    const lines: string[] = [
      translate('Base: {{amount}}', {
        amount: format(baseBudget, 'financial'),
      }),
    ];
    if (hasRolloverCover) {
      lines.push(
        translate('→| +{{cover}} overspending rollover', {
          cover: format(rolloverCover, 'financial'),
        }),
      );
    }
    for (const transfer of catTransfers) {
      const isIncoming = transfer.to === category.id;
      const otherId = isIncoming ? transfer.from : transfer.to;
      const otherName = categoriesById[otherId]?.name ?? otherId;
      lines.push(
        isIncoming
          ? translate('⇄ +{{amount}} from {{name}}', {
              amount: format(transfer.amount, 'financial'),
              name: otherName,
            })
          : translate('⇄ −{{amount}} to {{name}}', {
              amount: format(transfer.amount, 'financial'),
              name: otherName,
            }),
      );
    }
    if (hasRolloverCover || hasBudgetTransfer) {
      lines.push(`= ${format(effectiveBudget, 'financial')}`);
    }
    if (hasCarryoverIn) {
      lines.push(
        carryoverIn > 0
          ? translate('→ +{{amount}} carried over from last month', {
              amount: format(carryoverIn, 'financial'),
            })
          : translate('→ −{{amount}} carried over from last month', {
              amount: format(Math.abs(carryoverIn), 'financial'),
            }),
      );
    }
    budgetBreakdownTooltip = lines.join('\n');
  }
  // Income rows without a goal keep their plain received amount
  const showsIncomeGoal =
    category.is_income && isGoalTemplatesEnabled && goal != null;

  return (
    <View
      style={{
        flex: 1,
        flexDirection: 'row',
        backgroundColor: monthUtils.isCurrentMonth(month)
          ? theme.budgetCurrentMonth
          : theme.budgetOtherMonth,
        '& .hover-visible': {
          opacity: 0,
          transition: 'opacity .25s',
        },
        '&:hover .hover-visible, & .force-visible .hover-visible': {
          opacity: 1,
        },
        '& .hover-expand': {
          maxWidth: 0,
          overflow: 'hidden',
          transition: 'max-width 0s .25s',
        },
        '&:hover .hover-expand, & .hover-expand.force-visible': {
          maxWidth: '300px',
          overflow: 'visible',
          transition: 'max-width 0s linear 0s',
        },
      }}
    >
      <View
        style={{
          flex: 1,
          flexDirection: 'row',
        }}
      >
        {!editing && (
          <>
            <View
              style={{
                paddingLeft: 3,
                alignItems: 'center',
                justifyContent: 'center',
                borderTopWidth: 1,
                borderBottomWidth: 1,
                borderColor: theme.tableBorder,
              }}
            >
              <NotesButton
                id={`${category.id}-${month}`}
                defaultColor={theme.pageTextLight}
              />
            </View>
            <View
              className={`hover-expand ${menuOpen ? 'force-visible' : ''}`}
              style={{
                flexDirection: 'row',
                flexShrink: 0,
                paddingLeft: 3,
                alignItems: 'center',
                justifyContent: 'center',
                borderTopWidth: 1,
                borderBottomWidth: 1,
                borderColor: theme.tableBorder,
              }}
            >
              <Button
                ref={triggerRef}
                variant="bare"
                onPress={() => setMenuOpen(true)}
                style={{
                  padding: 3,
                }}
              >
                <SvgCheveronDown
                  width={14}
                  height={14}
                  className="hover-visible"
                />
              </Button>

              <Popover
                triggerRef={triggerRef}
                isOpen={menuOpen}
                onOpenChange={() => setMenuOpen(false)}
                placement="bottom start"
              >
                <BudgetMenu
                  onCopyLastMonthAverage={() => {
                    onMenuAction(month, 'copy-single-last', {
                      category: category.id,
                    });
                    showUndoNotification({
                      message: t(`Budget set to last month's budget.`),
                    });
                  }}
                  onSetMonthsAverage={numberOfMonths => {
                    if (
                      numberOfMonths !== 3 &&
                      numberOfMonths !== 6 &&
                      numberOfMonths !== 12
                    ) {
                      return;
                    }

                    onMenuAction(month, `set-single-${numberOfMonths}-avg`, {
                      category: category.id,
                    });
                    showUndoNotification({
                      message: t(
                        'Budget set to {{numberOfMonths}}-month average.',
                        { numberOfMonths },
                      ),
                    });
                  }}
                  onApplyBudgetTemplate={() => {
                    onMenuAction(month, 'apply-single-category-template', {
                      category: category.id,
                    });
                    showUndoNotification({
                      message: t(`Budget template applied.`),
                    });
                  }}
                  onCopyUntilYearEnd={() => {
                    onMenuAction(month, 'copy-until-year-end', {
                      category: category.id,
                    });
                    showUndoNotification({
                      message: t(`Budget copied until year end.`),
                    });
                  }}
                />
              </Popover>
            </View>
          </>
        )}
        <TrackingSheetCell
          name="budget"
          exposed={editing}
          focused={editing}
          width="flex"
          onExpose={() => onEdit(category.id, month)}
          style={{ ...(editing && { zIndex: 100 }), ...styles.tnum }}
          textAlign="right"
          valueStyle={{
            cursor: 'default',
            margin: 1,
            padding: '0 4px',
            borderRadius: 4,
            ':hover': {
              boxShadow: 'inset 0 0 0 1px ' + theme.pageTextSubdued,
              backgroundColor: theme.budgetCurrentMonth,
            },
          }}
          title={budgetBreakdownTooltip}
          valueProps={{
            binding: trackingBudget.catBudgeted(category.id),
            type: 'financial',
            getValueStyle: value =>
              makeAmountGrey(
                !editing && (hasRolloverCover || hasBudgetTransfer)
                  ? effectiveBudget
                  : value,
              ),
            formatExpr: format.forEdit,
            unformatExpr: format.fromEdit,
          }}
          formatter={
            !editing &&
            (hasRolloverCover || hasBudgetTransfer || hasCarryoverIn)
              ? () => (
                  <View
                    style={{
                      alignItems: 'flex-end',
                      lineHeight: 1.15,
                    }}
                  >
                    <Text>{format(effectiveBudget, 'financial')}</Text>
                    <View
                      style={{
                        flexDirection: 'row',
                        alignItems: 'center',
                        gap: 4,
                      }}
                    >
                      {hasCarryoverIn && (
                        <Text
                          style={{
                            fontSize: 9,
                            color:
                              carryoverIn > 0
                                ? theme.budgetNumberPositive
                                : theme.warningText,
                          }}
                        >
                          → {carryoverIn > 0 ? '+' : '−'}
                          {format(Math.abs(carryoverIn), 'financial')}
                        </Text>
                      )}
                      {hasRolloverCover && (
                        <Text
                          style={{
                            fontSize: 9,
                            color: theme.warningText,
                          }}
                        >
                          →| +{format(rolloverCover, 'financial')}
                        </Text>
                      )}
                      {hasBudgetTransfer && (
                        <Text
                          style={{
                            fontSize: 9,
                            color:
                              budgetTransfer > 0
                                ? theme.budgetNumberPositive
                                : theme.warningText,
                          }}
                        >
                          ⇄ {budgetTransfer > 0 ? '+' : '−'}
                          {format(Math.abs(budgetTransfer), 'financial')}
                        </Text>
                      )}
                    </View>
                  </View>
                )
              : undefined
          }
          inputProps={{
            onBlur: () => {
              onEdit(null);
            },
            style: {
              backgroundColor: theme.budgetCurrentMonth,
            },
          }}
          onSave={(parsedIntegerAmount: number | null) => {
            onBudgetAction(month, 'budget-amount', {
              category: category.id,
              amount: parsedIntegerAmount ?? 0,
            });
          }}
        />
      </View>
      <Field name="spent" width="flex" style={{ textAlign: 'right' }}>
        <View
          data-testid="category-month-spent"
          onClick={() => onShowActivity(category.id, month)}
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: showScheduleIndicator
              ? 'space-between'
              : 'flex-end',
            gap: 2,
          }}
        >
          {showScheduleIndicator && (
            <View title={description}>
              <Button
                variant="bare"
                style={{
                  color:
                    scheduleStatus === 'missed'
                      ? theme.budgetNumberNegative
                      : scheduleStatus === 'due'
                        ? theme.templateNumberUnderFunded
                        : theme.upcomingText,
                }}
                onPress={() =>
                  schedule._account
                    ? navigate(`/accounts/${schedule._account}`)
                    : navigate('/accounts')
                }
              >
                {isScheduleRecurring ? (
                  <SvgArrowsSynchronize style={{ width: 12, height: 12 }} />
                ) : (
                  <SvgCalendar3 style={{ width: 12, height: 12 }} />
                )}
              </Button>
            </View>
          )}
          {showsIncomeGoal ? (
            // Shows the income goal on the amount received. The wrapper keeps
            // the goal ring beside the amount, after any schedule indicator
            <View style={{ flexDirection: 'row', alignItems: 'center' }}>
              <BalanceWithCarryover
                isIncome
                carryover={trackingBudget.catCarryover(category.id)}
                balance={trackingBudget.catSumAmount(category.id)}
                goal={trackingBudget.catGoal(category.id)}
                budgeted={trackingBudget.catBudgeted(category.id)}
                longGoal={trackingBudget.catLongGoal(category.id)}
              />
            </View>
          ) : (
            <TrackingCellValue
              binding={trackingBudget.catSumAmount(category.id)}
              type="financial"
            >
              {props => (
                <CellValueText
                  {...props}
                  className={css({
                    cursor: 'pointer',
                    ':hover': {
                      textDecoration: 'underline',
                    },
                    ...makeAmountGrey(props.value),
                  })}
                />
              )}
            </TrackingCellValue>
          )}
        </View>
      </Field>

      {!category.is_income && (
        <Field
          name="balance"
          width="flex"
          style={{ paddingRight: styles.monthRightPadding, textAlign: 'right' }}
        >
          <Button
            variant="bare"
            ref={triggerBalanceMenuRef}
            onPress={() => !category.is_income && setBalanceMenuOpen(true)}
            style={{
              justifyContent: 'flex-end',
              background: 'transparent',
              width: '100%',
              padding: 0,
            }}
          >
            <BalanceWithCarryover
              isDisabled={category.is_income}
              carryover={trackingBudget.catCarryover(category.id)}
              overspendRollover={trackingBudget.catOverspendRollover(
                category.id,
              )}
              overspendAccepted={trackingBudget.catOverspendAccepted(
                category.id,
              )}
              balance={trackingBudget.catBalance(category.id)}
              goal={trackingBudget.catGoal(category.id)}
              budgeted={trackingBudget.catBudgeted(category.id)}
              longGoal={trackingBudget.catLongGoal(category.id)}
              category={category}
            />
          </Button>

          <Popover
            triggerRef={triggerBalanceMenuRef}
            isOpen={balanceMenuOpen}
            onOpenChange={() => setBalanceMenuOpen(false)}
            placement="bottom end"
          >
            <BalanceMenu
              categoryId={category.id}
              header={
                <GoalStatus
                  balance={trackingBudget.catBalance(category.id)}
                  goal={trackingBudget.catGoal(category.id)}
                  budgeted={trackingBudget.catBudgeted(category.id)}
                  longGoal={trackingBudget.catLongGoal(category.id)}
                  category={category}
                  style={{
                    padding: 10,
                    borderBottom: '1px solid ' + theme.menuBorder,
                  }}
                />
              }
              onCarryover={carryover => {
                onMenuAction(month, 'carryover', {
                  category: category.id,
                  flag: carryover,
                });
              }}
              onOverspendRollover={flag => {
                onMenuAction(month, 'overspend-rollover', {
                  category: category.id,
                  flag,
                });
                showUndoNotification({
                  message: flag
                    ? translate(
                        'Overspending will roll over to next month only.',
                      )
                    : translate('Overspending rollover removed.'),
                });
              }}
              onAcceptOverspending={amount => {
                onMenuAction(month, 'accept-overspending', {
                  category: category.id,
                  amount,
                });
                showUndoNotification({
                  message:
                    amount != null
                      ? translate('Overspending accepted for this month.')
                      : translate('Accepted overspending removed.'),
                });
              }}
              onTransfer={() => {
                setBalanceMenuOpen(false);
                dispatch(
                  pushModal({
                    modal: {
                      name: 'tracking-budget-transfer',
                      options: {
                        month,
                        mode: 'transfer-out',
                        categoryId: category.id,
                        onBudgetAction,
                      },
                    },
                  }),
                );
              }}
              onCover={() => {
                setBalanceMenuOpen(false);
                dispatch(
                  pushModal({
                    modal: {
                      name: 'tracking-budget-transfer',
                      options: {
                        month,
                        mode: 'cover-from',
                        categoryId: category.id,
                        onBudgetAction,
                      },
                    },
                  }),
                );
              }}
              onManageTransfers={() => {
                setBalanceMenuOpen(false);
                dispatch(
                  pushModal({
                    modal: {
                      name: 'tracking-budget-transfer',
                      options: {
                        month,
                        mode: 'manage',
                        categoryId: category.id,
                        onBudgetAction,
                      },
                    },
                  }),
                );
              }}
              transferCount={catTransfers.length}
            />
          </Popover>
        </Field>
      )}
    </View>
  );
});

export { BudgetSummary } from './budgetsummary/BudgetSummary';

export const ExpenseGroupMonth = GroupMonth;
export const ExpenseCategoryMonth = CategoryMonth;

export const IncomeGroupMonth = GroupMonth;
export const IncomeCategoryMonth = CategoryMonth;

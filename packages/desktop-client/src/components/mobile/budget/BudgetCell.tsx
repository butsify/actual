import { useCallback } from 'react';
import type { ComponentPropsWithoutRef } from 'react';
import { useTranslation } from 'react-i18next';

import { Button } from '@actual-app/components/button';
import { styles } from '@actual-app/components/styles';
import { Text } from '@actual-app/components/text';
import { theme } from '@actual-app/components/theme';
import { View } from '@actual-app/components/view';
import { send } from '@actual-app/core/platform/client/connection';
import * as monthUtils from '@actual-app/core/shared/months';
import type { CategoryEntity } from '@actual-app/core/types/models';
import { AutoTextSize } from 'auto-text-size';

import { makeAmountGrey } from '#components/budget/util';
import { PrivacyFilter } from '#components/PrivacyFilter';
import { CellValue } from '#components/spreadsheet/CellValue';
import { useFormat } from '#hooks/useFormat';
import { useLocale } from '#hooks/useLocale';
import { useNotes } from '#hooks/useNotes';
import { useSyncedPref } from '#hooks/useSyncedPref';
import { useUndo } from '#hooks/useUndo';
import { pushModal } from '#modals/modalsSlice';
import { useDispatch } from '#redux';
import type { Binding } from '#spreadsheet';

import { getColumnWidth, PILL_STYLE } from './BudgetTable';

type BudgetCellProps = Omit<
  ComponentPropsWithoutRef<
    typeof CellValue<'tracking-budget', 'budget' | 'effective-budget'>
  >,
  'binding'
> & {
  binding:
    | Binding<'envelope-budget', 'budget'>
    | Binding<'tracking-budget', 'budget' | 'effective-budget'>;
  category: CategoryEntity;
  month: string;
  rolloverCover?: number;
  budgetTransfer?: number;
  carryoverIn?: number;
  onBudgetAction: (month: string, action: string, args: unknown) => void;
};

export function BudgetCell({
  binding,
  category,
  month,
  rolloverCover = 0,
  budgetTransfer = 0,
  carryoverIn = 0,
  onBudgetAction,
  children,
  ...props
}: BudgetCellProps) {
  const { t } = useTranslation();
  const locale = useLocale();
  const columnWidth = getColumnWidth();
  const dispatch = useDispatch();
  const format = useFormat();
  const { showUndoNotification } = useUndo();
  const [budgetType = 'envelope'] = useSyncedPref('budgetType');
  const categoryNotes = useNotes(category.id);

  const onSaveNotes = useCallback(async (id: string, notes: string) => {
    await send('notes-save', { id, note: notes });
  }, []);

  const onEditNotes = useCallback(
    (id: string, month: string) => {
      dispatch(
        pushModal({
          modal: {
            name: 'notes',
            options: {
              id,
              name:
                category.name +
                ' - ' +
                monthUtils.format(month, "MMMM ''yy", locale),
              onSave: onSaveNotes,
            },
          },
        }),
      );
    },
    [category.name, locale, dispatch, onSaveNotes],
  );

  const onOpenCategoryBudgetMenu = useCallback(() => {
    const sharedOptions = {
      categoryId: category.id,
      month,
      onEditNotes,
      onUpdateBudget: (amount: number) => {
        onBudgetAction(month, 'budget-amount', {
          category: category.id,
          amount,
        });
        showUndoNotification({
          message: `${category.name} budget has been updated to ${format(amount, 'financial')}.`,
        });
      },
      onCopyLastMonthAverage: () => {
        onBudgetAction(month, 'copy-single-last', {
          category: category.id,
        });
        showUndoNotification({
          message: `${category.name} budget has been set to last month's budgeted amount.`,
        });
      },
      onSetMonthsAverage: (numberOfMonths: number) => {
        if (
          numberOfMonths !== 3 &&
          numberOfMonths !== 6 &&
          numberOfMonths !== 12
        ) {
          return;
        }
        onBudgetAction(month, `set-single-${numberOfMonths}-avg`, {
          category: category.id,
        });
        showUndoNotification({
          message: `${category.name} budget has been set to ${numberOfMonths === 12 ? 'yearly' : `${numberOfMonths} month`} average.`,
        });
      },
      onApplyBudgetTemplate: () => {
        onBudgetAction(month, 'apply-single-category-template', {
          category: category.id,
        });
        showUndoNotification({
          message: `${category.name} budget templates have been applied.`,
          pre: categoryNotes ?? undefined,
        });
      },
    };

    if (budgetType === 'envelope') {
      dispatch(
        pushModal({
          modal: {
            name: 'envelope-budget-menu',
            options: sharedOptions,
          },
        }),
      );
    } else {
      dispatch(
        pushModal({
          modal: {
            name: 'tracking-budget-menu',
            options: {
              ...sharedOptions,
              onCopyUntilYearEnd: () => {
                onBudgetAction(month, 'copy-until-year-end', {
                  category: category.id,
                });
                showUndoNotification({
                  message: t('{{categoryName}} budget copied until year end.', {
                    categoryName: category.name,
                  }),
                });
              },
            },
          },
        }),
      );
    }
  }, [
    budgetType,
    category.id,
    category.name,
    categoryNotes,
    dispatch,
    month,
    onBudgetAction,
    showUndoNotification,
    onEditNotes,
    format,
    t,
  ]);

  return (
    <CellValue
      binding={
        binding as Binding<'tracking-budget', 'budget' | 'effective-budget'>
      }
      type="financial"
      aria-label={t('Budgeted amount for {{categoryName}} category', {
        categoryName: category.name,
      })}
      {...props}
    >
      {({ type, name, value }) =>
        children?.({
          type,
          name,
          value,
        }) || (
          <Button
            variant="bare"
            style={{
              ...PILL_STYLE,
              maxWidth: columnWidth,
              ...makeAmountGrey(value),
            }}
            onPress={onOpenCategoryBudgetMenu}
            aria-label={t('Open budget menu for {{categoryName}} category', {
              categoryName: category.name,
            })}
          >
            <PrivacyFilter>
              <View style={{ alignItems: 'flex-end', lineHeight: 1.1 }}>
                <AutoTextSize
                  key={value}
                  as={Text}
                  minFontSizePx={6}
                  maxFontSizePx={12}
                  mode="oneline"
                  style={{
                    ...styles.tnum,
                    maxWidth: columnWidth,
                    textAlign: 'right',
                    fontSize: 12,
                  }}
                >
                  {format(value, type)}
                </AutoTextSize>
                {(carryoverIn !== 0 ||
                  rolloverCover > 0 ||
                  budgetTransfer !== 0) && (
                  <View
                    style={{
                      flexDirection: 'row',
                      alignItems: 'center',
                      justifyContent: 'flex-end',
                      gap: 3,
                      maxWidth: columnWidth,
                    }}
                  >
                    {carryoverIn !== 0 && (
                      <Text
                        style={{
                          ...styles.tnum,
                          fontSize: 8,
                          lineHeight: 1,
                          color:
                            carryoverIn > 0
                              ? theme.budgetNumberPositive
                              : theme.warningText,
                          textAlign: 'right',
                        }}
                      >
                        →{carryoverIn > 0 ? '+' : '−'}
                        {format(Math.abs(carryoverIn), 'financial')}
                      </Text>
                    )}
                    {rolloverCover > 0 && (
                      <Text
                        style={{
                          ...styles.tnum,
                          fontSize: 8,
                          lineHeight: 1,
                          color: theme.warningText,
                          textAlign: 'right',
                        }}
                      >
                        →|−{format(rolloverCover, 'financial')}
                      </Text>
                    )}
                    {budgetTransfer !== 0 && (
                      <Text
                        style={{
                          ...styles.tnum,
                          fontSize: 8,
                          lineHeight: 1,
                          color:
                            budgetTransfer > 0
                              ? theme.budgetNumberPositive
                              : theme.warningText,
                          textAlign: 'right',
                        }}
                      >
                        ⇄{budgetTransfer > 0 ? '+' : '−'}
                        {format(Math.abs(budgetTransfer), 'financial')}
                      </Text>
                    )}
                  </View>
                )}
              </View>
            </PrivacyFilter>
          </Button>
        )
      }
    </CellValue>
  );
}

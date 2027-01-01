import { useState } from 'react';
import { Trans, useTranslation } from 'react-i18next';

import type { MenuItemObject } from '@actual-app/components/menu';
import { styles } from '@actual-app/components/styles';
import { Text } from '@actual-app/components/text';
import { theme } from '@actual-app/components/theme';
import { spacing } from '@actual-app/components/tokens';
import { View } from '@actual-app/components/view';
import { amountToInteger, integerToAmount } from '@actual-app/core/shared/util';
import type { CategoryEntity, NoteEntity } from '@actual-app/core/types/models';

import { MobileSheet } from '#components/mobile/MobileSheet';
import { MobileSheetMenuRows } from '#components/mobile/MobileSheetMenuRows';
import { MobileSheetNotes } from '#components/mobile/MobileSheetNotes';
import { MobileSheetRow } from '#components/mobile/MobileSheetRow';
import { MobileSheetSection } from '#components/mobile/MobileSheetSection';
import { AmountInput } from '#components/mobile/transactions/AmountInput';
import { CALCULATOR_KEYBOARD_HEIGHT } from '#components/mobile/transactions/CalculatorKeyboard';
import { useCategory } from '#hooks/useCategory';
import { useFeatureFlag } from '#hooks/useFeatureFlag';
import { useFormat } from '#hooks/useFormat';
import { useNotes } from '#hooks/useNotes';
import type { Modal as ModalType } from '#modals/modalsSlice';

type BudgetMenuSheetProps = {
  name: Extract<
    ModalType['name'],
    'envelope-budget-menu' | 'tracking-budget-menu'
  >;
  categoryId: CategoryEntity['id'];
  month: string;
  budgeted: number;
  rolloverCover?: number;
  budgetTransfer?: number;
  carryoverIn?: number;
  items: MenuItemObject<string>[];
  onMenuSelect: (name: string) => void;
  onUpdateBudget: (amount: number) => void;
  onEditNotes: (id: NoteEntity['id'], month: string) => void;
};

export function BudgetMenuSheet({
  name,
  categoryId,
  month,
  budgeted,
  rolloverCover = 0,
  budgetTransfer = 0,
  carryoverIn = 0,
  items,
  onMenuSelect,
  onUpdateBudget,
  onEditNotes,
}: BudgetMenuSheetProps) {
  const { t } = useTranslation();
  const format = useFormat();
  const { data: category } = useCategory(categoryId);
  const isMobileCalculatorEnabled = useFeatureFlag('mobileCalculator');
  const [isCalculatorOpen, setIsCalculatorOpen] = useState(false);
  const notesId = `${categoryId}-${month}`;
  const notes = useNotes(notesId);

  if (!category) {
    return null;
  }

  return (
    <MobileSheet
      name={name}
      title={category.name}
      wrapperStyle={{
        paddingBottom: isCalculatorOpen ? CALCULATOR_KEYBOARD_HEIGHT : 0,
      }}
    >
      {({ close }) => (
        <>
          <View
            style={{
              justifyContent: 'center',
              alignItems: 'center',
              padding: `${spacing.xs}px ${spacing.md}px ${spacing.md}px`,
            }}
          >
            <Text
              style={{
                ...styles.smallText,
                color: theme.pageTextLight,
                marginBottom: spacing.xxs,
              }}
            >
              <Trans>Budgeted</Trans>
            </Text>
            <AmountInput
              value={integerToAmount(budgeted)}
              onEnter={close}
              onChange={amount => onUpdateBudget(amountToInteger(amount))}
              onFocus={() => setIsCalculatorOpen(isMobileCalculatorEnabled)}
              onBlur={() => setIsCalculatorOpen(false)}
              data-testid="budget-amount"
              variant="large"
            />
            {budgetTransfer !== 0 && (
              <Text
                style={{
                  ...styles.smallText,
                  color: theme.pageTextSubdued,
                  marginTop: spacing.xxs,
                  textAlign: 'center',
                }}
              >
                {`⇄ ${budgetTransfer > 0 ? '+' : '−'}${format(Math.abs(budgetTransfer), 'financial')} ${t('transfers')}`}{' '}
                = {format(budgeted + budgetTransfer, 'financial')}
              </Text>
            )}
            {rolloverCover > 0 && (
              <Text
                style={{
                  ...styles.smallText,
                  color: theme.warningText,
                  marginTop: spacing.xxs,
                  textAlign: 'center',
                }}
              >
                {t('→| −{{cover}} overspending from last month', {
                  cover: format(rolloverCover, 'financial'),
                })}
              </Text>
            )}
            {carryoverIn !== 0 && (
              <Text
                style={{
                  ...styles.smallText,
                  color:
                    carryoverIn > 0
                      ? theme.budgetNumberPositive
                      : theme.warningText,
                  marginTop: spacing.xxs,
                  textAlign: 'center',
                }}
              >
                {carryoverIn > 0
                  ? t('→ +{{amount}} carried over from last month', {
                      amount: format(carryoverIn, 'financial'),
                    })
                  : t('→ −{{amount}} carried over from last month', {
                      amount: format(Math.abs(carryoverIn), 'financial'),
                    })}
              </Text>
            )}
          </View>
          {notes && <MobileSheetNotes notes={notes} />}

          <MobileSheetSection>
            <MobileSheetRow
              label={t('Edit notes')}
              onPress={() => onEditNotes(notesId, month)}
            />
            <MobileSheetMenuRows
              items={items}
              onSelect={itemName => {
                onMenuSelect(itemName);
                close();
              }}
            />
          </MobileSheetSection>
        </>
      )}
    </MobileSheet>
  );
}

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Trans, useTranslation } from 'react-i18next';

import { Button } from '@actual-app/components/button';
import { SvgTrash } from '@actual-app/components/icons/v1';
import { Input } from '@actual-app/components/input';
import { styles } from '@actual-app/components/styles';
import { Text } from '@actual-app/components/text';
import { theme } from '@actual-app/components/theme';
import { View } from '@actual-app/components/view';
import { send } from '@actual-app/core/platform/client/connection';
import type { IntegerAmount } from '@actual-app/core/shared/util';
import type { CategoryEntity } from '@actual-app/core/types/models';

import { Modal, ModalCloseButton, ModalHeader } from '#components/common/Modal';
import { AmountInput } from '#components/util/AmountInput';
import { useCategories } from '#hooks/useCategories';
import { useFormat } from '#hooks/useFormat';
import { useSyncedPref } from '#hooks/useSyncedPref';
import { useTrackingBudgetTransfers } from '#hooks/useTrackingBudgetTransfers';
import { useUndo } from '#hooks/useUndo';
import { collapseModals } from '#modals/modalsSlice';
import type { Modal as ModalType } from '#modals/modalsSlice';
import { useDispatch } from '#redux';

type TrackingBudgetTransferModalProps = Extract<
  ModalType,
  { name: 'tracking-budget-transfer' }
>['options'];

export function TrackingBudgetTransferModal({
  month,
  mode,
  categoryId,
  onBudgetAction,
  rootModalName,
}: TrackingBudgetTransferModalProps) {
  const { t } = useTranslation();
  const format = useFormat();
  const dispatch = useDispatch();
  const { showUndoNotification } = useUndo();
  const [hideFraction] = useSyncedPref('hideFraction');
  const { data: { grouped: categoryGroups = [], list: categories = [] } = {} } =
    useCategories();
  const { transfers, getCategoryTransfers } = useTrackingBudgetTransfers(month);

  const [balancesById, setBalancesById] = useState<Record<string, number>>({});
  const [balancesLoaded, setBalancesLoaded] = useState(false);
  const [selectedCategoryId, setSelectedCategoryId] = useState<string>('');
  const [amount, setAmount] = useState<IntegerAmount>(0);
  const [hasInitializedAmount, setHasInitializedAmount] = useState(false);
  const [search, setSearch] = useState('');

  useEffect(() => {
    let active = true;
    async function loadBalances() {
      try {
        const values = await send('tracking-budget-month', { month });
        if (!active || !Array.isArray(values)) {
          return;
        }
        const nextBalances: Record<string, number> = {};
        for (const item of values) {
          const nameParts = item.name.split('!');
          const cellName = nameParts[nameParts.length - 1];
          if (cellName.startsWith('leftover-')) {
            const catId = cellName.slice('leftover-'.length);
            nextBalances[catId] =
              typeof item.value === 'number' ? item.value : 0;
          }
        }
        setBalancesById(nextBalances);
      } finally {
        if (active) {
          setBalancesLoaded(true);
        }
      }
    }
    void loadBalances();
    return () => {
      active = false;
    };
  }, [month, transfers]);

  const categoriesById = useMemo(() => {
    const map: Record<string, CategoryEntity> = {};
    for (const cat of categories) {
      map[cat.id] = cat;
    }
    return map;
  }, [categories]);

  const activeCategory = categoryId ? categoriesById[categoryId] : undefined;

  const eligibleCategories = useMemo(() => {
    return categoryGroups
      .filter(group => !group.is_income && !group.hidden)
      .flatMap(group =>
        (group.categories ?? [])
          .filter(cat => !cat.hidden && cat.id !== categoryId)
          .map(cat => ({
            id: cat.id,
            name: cat.name,
            groupName: group.name,
            balance: balancesById[cat.id] ?? 0,
          })),
      );
  }, [balancesById, categoryGroups, categoryId]);

  const selectableCategories = useMemo(() => {
    const base =
      mode === 'cover-from'
        ? eligibleCategories.filter(cat => cat.balance > 0)
        : eligibleCategories;
    const query = search.trim().toLowerCase();
    if (!query) {
      return base;
    }
    return base.filter(
      cat =>
        cat.name.toLowerCase().includes(query) ||
        cat.groupName.toLowerCase().includes(query),
    );
  }, [eligibleCategories, mode, search]);

  const sourceAvailable =
    mode === 'transfer-out' && categoryId
      ? Math.max(0, balancesById[categoryId] ?? 0)
      : mode === 'cover-from' && selectedCategoryId
        ? Math.max(0, balancesById[selectedCategoryId] ?? 0)
        : 0;

  const targetOverspent =
    mode === 'cover-from' && categoryId
      ? Math.abs(Math.min(0, balancesById[categoryId] ?? 0))
      : 0;

  useEffect(() => {
    if (!balancesLoaded || hasInitializedAmount) {
      return;
    }
    if (mode === 'transfer-out') {
      setAmount(sourceAvailable);
      setHasInitializedAmount(true);
    } else if (mode === 'cover-from') {
      setAmount(targetOverspent);
      setHasInitializedAmount(true);
    }
  }, [
    balancesLoaded,
    hasInitializedAmount,
    mode,
    sourceAvailable,
    targetOverspent,
  ]);

  const onSelectCategory = useCallback(
    (catId: string) => {
      setSelectedCategoryId(catId);
      if (mode === 'cover-from') {
        const available = Math.max(0, balancesById[catId] ?? 0);
        setAmount(Math.min(targetOverspent || available, available));
      }
    },
    [balancesById, mode, targetOverspent],
  );

  const fromId = mode === 'transfer-out' ? categoryId : selectedCategoryId;
  const toId = mode === 'transfer-out' ? selectedCategoryId : categoryId;
  const fromName = fromId ? categoriesById[fromId]?.name : '';
  const toName = toId ? categoriesById[toId]?.name : '';
  const fromBalance = fromId ? (balancesById[fromId] ?? 0) : 0;
  const toBalance = toId ? (balancesById[toId] ?? 0) : 0;

  const isExceedingAvailable =
    (mode === 'transfer-out' && amount > sourceAvailable) ||
    (mode === 'cover-from' &&
      Boolean(selectedCategoryId) &&
      amount > sourceAvailable);

  const canSubmit =
    (mode === 'transfer-out' || mode === 'cover-from') &&
    balancesLoaded &&
    Boolean(fromId) &&
    Boolean(toId) &&
    fromId !== toId &&
    amount > 0 &&
    !isExceedingAvailable;

  const relevantTransfers = useMemo(() => {
    if (categoryId) {
      return getCategoryTransfers(categoryId);
    }
    return transfers;
  }, [categoryId, getCategoryTransfers, transfers]);

  const title =
    mode === 'transfer-out'
      ? activeCategory
        ? t('Transfer from {{name}}', { name: activeCategory.name })
        : t('Transfer budget')
      : mode === 'cover-from'
        ? activeCategory
          ? t('Cover {{name}}', { name: activeCategory.name })
          : t('Cover overspending')
        : activeCategory
          ? t('Transfers: {{name}}', { name: activeCategory.name })
          : t('Budget transfers');

  const handleSubmit = (close: () => void) => {
    if (!canSubmit || !fromId || !toId) {
      return;
    }
    onBudgetAction(month, 'add-tracking-transfer', {
      from: fromId,
      to: toId,
      amount,
    });
    showUndoNotification({
      message: t('Transferred {{amount}} from {{from}} to {{to}}.', {
        amount: format(amount, 'financial'),
        from: fromName,
        to: toName,
      }),
    });
    if (rootModalName) {
      dispatch(collapseModals({ rootModalName }));
    } else {
      close();
    }
  };

  const handleRemoveTransfer = (id: string) => {
    onBudgetAction(month, 'remove-tracking-transfer', { id });
    showUndoNotification({
      message: t('Budget transfer removed.'),
    });
  };

  const handleAmountTextChange = (text: string) => {
    const parsed = format.fromEdit(text);
    if (typeof parsed === 'number' && Number.isFinite(parsed)) {
      setAmount(Math.max(0, Math.round(parsed)));
    } else if (text.trim() === '') {
      setAmount(0);
    }
  };

  return (
    <Modal name="tracking-budget-transfer">
      {({ state }) => (
        <>
          <ModalHeader
            title={title}
            rightContent={<ModalCloseButton onPress={() => state.close()} />}
          />

          <View style={{ gap: 12, minWidth: 300, maxWidth: 460 }}>
            {(mode === 'transfer-out' || mode === 'cover-from') && (
              <>
                <View style={{ gap: 6 }}>
                  <View
                    style={{
                      flexDirection: 'row',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                    }}
                  >
                    <Text style={{ fontWeight: 600 }}>
                      {mode === 'transfer-out'
                        ? t('Amount to transfer')
                        : t('Amount to cover')}
                    </Text>
                    {(mode === 'transfer-out' || selectedCategoryId) && (
                      <Button
                        variant="bare"
                        style={{
                          padding: '2px 6px',
                          fontSize: 12,
                          color: theme.pageTextLink,
                        }}
                        onPress={() =>
                          setAmount(
                            mode === 'transfer-out'
                              ? sourceAvailable
                              : Math.min(targetOverspent, sourceAvailable),
                          )
                        }
                      >
                        {t('Max: {{amount}}', {
                          amount: format(sourceAvailable, 'financial'),
                        })}
                      </Button>
                    )}
                  </View>
                  <AmountInput
                    value={amount}
                    sign="+"
                    zeroSign="+"
                    autoDecimals={String(hideFraction) !== 'true'}
                    inputStyle={{ height: styles.mobileMinHeight }}
                    onChangeValue={handleAmountTextChange}
                    onUpdate={next => setAmount(Math.abs(next))}
                    onEnter={() => handleSubmit(() => state.close())}
                  />
                  {isExceedingAvailable && (
                    <Text
                      role="alert"
                      style={{
                        ...styles.smallText,
                        color: theme.errorText,
                      }}
                    >
                      {t(
                        'Cannot transfer more than the available balance ({{amount}}).',
                        { amount: format(sourceAvailable, 'financial') },
                      )}
                    </Text>
                  )}
                </View>

                <View style={{ gap: 6 }}>
                  <Text style={{ fontWeight: 600 }}>
                    {mode === 'transfer-out' ? t('To:') : t('From:')}
                  </Text>
                  <Input
                    placeholder={t('Filter categories...')}
                    value={search}
                    onChangeValue={setSearch}
                  />
                  <View
                    style={{
                      maxHeight: 210,
                      overflowY: 'auto',
                      borderWidth: 1,
                      borderColor: theme.tableBorder,
                      borderRadius: 6,
                    }}
                  >
                    {selectableCategories.length === 0 ? (
                      <Text
                        style={{
                          padding: 12,
                          color: theme.pageTextSubdued,
                          textAlign: 'center',
                        }}
                      >
                        {mode === 'cover-from'
                          ? t(
                              'No categories with available balance left in this month.',
                            )
                          : t('No matching categories found.')}
                      </Text>
                    ) : (
                      selectableCategories.map(cat => {
                        const isSelected = cat.id === selectedCategoryId;
                        return (
                          <Button
                            key={cat.id}
                            variant="bare"
                            onPress={() => onSelectCategory(cat.id)}
                            style={{
                              width: '100%',
                              justifyContent: 'space-between',
                              padding: '8px 12px',
                              borderRadius: 0,
                              borderBottomWidth: 1,
                              borderColor: theme.tableBorder,
                              backgroundColor: isSelected
                                ? theme.tableRowBackgroundHighlight
                                : 'transparent',
                            }}
                          >
                            <View style={{ alignItems: 'flex-start' }}>
                              <Text
                                style={{
                                  fontWeight: isSelected ? 600 : 400,
                                  color: theme.pageText,
                                }}
                              >
                                {cat.name}
                              </Text>
                              <Text
                                style={{
                                  ...styles.verySmallText,
                                  color: theme.pageTextSubdued,
                                }}
                              >
                                {cat.groupName}
                              </Text>
                            </View>
                            <Text
                              style={{
                                ...styles.tnum,
                                color:
                                  cat.balance < 0
                                    ? theme.budgetNumberNegative
                                    : cat.balance > 0
                                      ? theme.budgetNumberPositive
                                      : theme.pageTextSubdued,
                              }}
                            >
                              {format(cat.balance, 'financial')}
                            </Text>
                          </Button>
                        );
                      })
                    )}
                  </View>
                </View>

                {fromId && toId && amount > 0 && (
                  <View
                    style={{
                      backgroundColor: theme.tableBackground,
                      borderWidth: 1,
                      borderColor: theme.tableBorder,
                      borderRadius: 6,
                      padding: 10,
                      gap: 4,
                    }}
                  >
                    <Text
                      style={{
                        ...styles.smallText,
                        fontWeight: 600,
                        color: theme.pageTextLight,
                      }}
                    >
                      <Trans>Preview</Trans>
                    </Text>
                    <View
                      style={{
                        flexDirection: 'row',
                        justifyContent: 'space-between',
                      }}
                    >
                      <Text style={styles.smallText}>{fromName}</Text>
                      <Text style={{ ...styles.smallText, ...styles.tnum }}>
                        {format(fromBalance, 'financial')} →{' '}
                        {format(fromBalance - amount, 'financial')}
                      </Text>
                    </View>
                    <View
                      style={{
                        flexDirection: 'row',
                        justifyContent: 'space-between',
                      }}
                    >
                      <Text style={styles.smallText}>{toName}</Text>
                      <Text style={{ ...styles.smallText, ...styles.tnum }}>
                        {format(toBalance, 'financial')} →{' '}
                        {format(toBalance + amount, 'financial')}
                      </Text>
                    </View>
                  </View>
                )}

                <View
                  style={{
                    flexDirection: 'row',
                    justifyContent: 'flex-end',
                    gap: 8,
                  }}
                >
                  <Button onPress={() => state.close()}>
                    <Trans>Cancel</Trans>
                  </Button>
                  <Button
                    variant="primary"
                    isDisabled={!canSubmit}
                    onPress={() => handleSubmit(() => state.close())}
                  >
                    <Trans>Transfer</Trans>
                  </Button>
                </View>
              </>
            )}

            {(mode === 'manage' || relevantTransfers.length > 0) && (
              <View
                style={{
                  gap: 6,
                  ...(mode !== 'manage' && {
                    borderTopWidth: 1,
                    borderColor: theme.tableBorder,
                    paddingTop: 10,
                  }),
                }}
              >
                <Text style={{ fontWeight: 600 }}>
                  {t('Existing transfers ({{count}})', {
                    count: relevantTransfers.length,
                  })}
                </Text>
                {relevantTransfers.length === 0 ? (
                  <Text
                    style={{
                      color: theme.pageTextSubdued,
                      paddingVertical: 10,
                    }}
                  >
                    <Trans>No budget transfers in this month.</Trans>
                  </Text>
                ) : (
                  <View
                    style={{
                      maxHeight: 240,
                      overflowY: 'auto',
                      borderWidth: 1,
                      borderColor: theme.tableBorder,
                      borderRadius: 6,
                    }}
                  >
                    {relevantTransfers.map(transfer => {
                      const transferFrom =
                        categoriesById[transfer.from]?.name ?? transfer.from;
                      const transferTo =
                        categoriesById[transfer.to]?.name ?? transfer.to;
                      return (
                        <View
                          key={transfer.id}
                          style={{
                            flexDirection: 'row',
                            alignItems: 'center',
                            justifyContent: 'space-between',
                            padding: '8px 10px',
                            borderBottomWidth: 1,
                            borderColor: theme.tableBorder,
                            gap: 8,
                          }}
                        >
                          <Text style={{ flex: 1, ...styles.smallText }}>
                            {transferFrom} → {transferTo}
                          </Text>
                          <Text
                            style={{
                              ...styles.smallText,
                              ...styles.tnum,
                              fontWeight: 600,
                            }}
                          >
                            {format(transfer.amount, 'financial')}
                          </Text>
                          <Button
                            variant="bare"
                            aria-label={t(
                              'Remove transfer of {{amount}} from {{from}} to {{to}}',
                              {
                                amount: format(transfer.amount, 'financial'),
                                from: transferFrom,
                                to: transferTo,
                              },
                            )}
                            onPress={() => handleRemoveTransfer(transfer.id)}
                            style={{ padding: 4, color: theme.errorText }}
                          >
                            <SvgTrash width={13} height={13} />
                          </Button>
                        </View>
                      );
                    })}
                  </View>
                )}
              </View>
            )}
          </View>
        </>
      )}
    </Modal>
  );
}

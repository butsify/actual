import { useEffect, useMemo, useState } from 'react';

import * as monthUtils from '@actual-app/core/shared/months';
import { groupById } from '@actual-app/core/shared/util';
import type { IntegerAmount } from '@actual-app/core/shared/util';
import type { CategoryEntity } from '@actual-app/core/types/models';

import { envelopeBudget, trackingBudget } from '#spreadsheet/bindings';

import { useCategories } from './useCategories';
import { useSpreadsheet } from './useSpreadsheet';
import { useSyncedPref } from './useSyncedPref';

type UseOverspentCategoriesProps = {
  month: string;
};

type UseOverspentCategoriesResult = {
  categories: CategoryEntity[];
  amountsByCategory: Map<CategoryEntity['id'], IntegerAmount>;
  totalAmount: IntegerAmount;
};

export function useOverspentCategories({
  month,
}: UseOverspentCategoriesProps): UseOverspentCategoriesResult {
  const spreadsheet = useSpreadsheet();
  const [budgetType = 'envelope'] = useSyncedPref('budgetType');

  const {
    data: { list: categories, grouped: categoryGroups } = {
      list: [],
      grouped: [],
    },
  } = useCategories();
  const categoryGroupsById = useMemo(
    () => groupById(categoryGroups),
    [categoryGroups],
  );

  const categoryBalanceBindings = useMemo(
    () =>
      categories.map(category => [
        category.id,
        budgetType === 'tracking'
          ? trackingBudget.catBalance(category.id)
          : envelopeBudget.catBalance(category.id),
      ]),
    [budgetType, categories],
  );

  const categoryCarryoverBindings = useMemo(
    () =>
      categories.map(category => [
        category.id,
        budgetType === 'tracking'
          ? trackingBudget.catCarryover(category.id)
          : envelopeBudget.catCarryover(category.id),
      ]),
    [budgetType, categories],
  );

  const categoryOverspendRolloverBindings = useMemo(
    () =>
      budgetType === 'tracking'
        ? categories.map(
            category =>
              [
                category.id,
                trackingBudget.catOverspendRollover(category.id),
              ] as const,
          )
        : [],
    [budgetType, categories],
  );

  const categoryOverspendAcceptedBindings = useMemo(
    () =>
      budgetType === 'tracking'
        ? categories.map(
            category =>
              [
                category.id,
                trackingBudget.catOverspendAccepted(category.id),
              ] as const,
          )
        : [],
    [budgetType, categories],
  );

  const [overspendingByCategory, setOverspendingByCategory] = useState<
    Record<string, IntegerAmount>
  >({});
  const [carryoverFlagByCategory, setCarryoverFlagByCategory] = useState<
    Record<string, boolean>
  >({});
  const [overspendRolloverByCategory, setOverspendRolloverByCategory] =
    useState<Record<string, boolean>>({});
  const [acceptedByCategory, setAcceptedByCategory] = useState<
    Record<string, IntegerAmount>
  >({});

  useEffect(() => {
    setOverspendingByCategory({});
    setCarryoverFlagByCategory({});
    setOverspendRolloverByCategory({});
    setAcceptedByCategory({});
  }, [month]);

  const sheetName = monthUtils.sheetForMonth(month);

  useEffect(() => {
    const unbindList: (() => void)[] = [];
    for (const [categoryId, carryoverBinding] of categoryCarryoverBindings) {
      const unbind = spreadsheet.bind(sheetName, carryoverBinding, result => {
        const isRolloverEnabled = Boolean(result.value);
        if (isRolloverEnabled) {
          setCarryoverFlagByCategory(prev => ({
            ...prev,
            [categoryId]: isRolloverEnabled,
          }));
        } else {
          // Update to remove covered category.
          setCarryoverFlagByCategory(prev => {
            const { [categoryId]: _, ...rest } = prev;
            return rest;
          });
        }
      });
      unbindList.push(unbind);
    }

    return () => {
      unbindList.forEach(unbind => unbind());
    };
  }, [categoryCarryoverBindings, sheetName, spreadsheet]);

  useEffect(() => {
    const unbindList: (() => void)[] = [];
    for (const [
      categoryId,
      rolloverBinding,
    ] of categoryOverspendRolloverBindings) {
      const unbind = spreadsheet.bind(sheetName, rolloverBinding, result => {
        const isEnabled = Boolean(result.value);
        if (isEnabled) {
          setOverspendRolloverByCategory(prev => ({
            ...prev,
            [categoryId]: true,
          }));
        } else {
          setOverspendRolloverByCategory(prev => {
            if (!(categoryId in prev)) {
              return prev;
            }
            const { [categoryId]: _, ...rest } = prev;
            return rest;
          });
        }
      });
      unbindList.push(unbind);
    }

    return () => {
      unbindList.forEach(unbind => unbind());
    };
  }, [categoryOverspendRolloverBindings, sheetName, spreadsheet]);

  useEffect(() => {
    const unbindList: (() => void)[] = [];
    for (const [
      categoryId,
      acceptedBinding,
    ] of categoryOverspendAcceptedBindings) {
      const unbind = spreadsheet.bind(sheetName, acceptedBinding, result => {
        const amount = result.value;
        if (typeof amount === 'number' && amount < 0) {
          setAcceptedByCategory(prev => ({
            ...prev,
            [categoryId]: amount,
          }));
        } else {
          setAcceptedByCategory(prev => {
            if (!(categoryId in prev)) {
              return prev;
            }
            const { [categoryId]: _, ...rest } = prev;
            return rest;
          });
        }
      });
      unbindList.push(unbind);
    }

    return () => {
      unbindList.forEach(unbind => unbind());
    };
  }, [categoryOverspendAcceptedBindings, sheetName, spreadsheet]);

  useEffect(() => {
    const unbindList: (() => void)[] = [];
    for (const [categoryId, balanceBinding] of categoryBalanceBindings) {
      const unbind = spreadsheet.bind(sheetName, balanceBinding, result => {
        const balance = result.value as number;
        if (balance < 0) {
          setOverspendingByCategory(prev => ({
            ...prev,
            [categoryId]: balance,
          }));
        } else if (balance >= 0) {
          // Update to remove covered category.
          setOverspendingByCategory(prev => {
            const { [categoryId]: _, ...rest } = prev;
            return rest;
          });
        }
      });
      unbindList.push(unbind);
    }

    return () => {
      unbindList.forEach(unbind => unbind());
    };
  }, [categoryBalanceBindings, sheetName, spreadsheet]);

  return useMemo(() => {
    // Ignore categories covered by carryover, one-month overspend rollover,
    // or an accepted overspending threshold that has not been exceeded.
    const categoryIdsToReturn = Object.keys(overspendingByCategory).filter(
      id => {
        if (carryoverFlagByCategory[id]) {
          return false;
        }
        if (budgetType === 'tracking') {
          if (overspendRolloverByCategory[id]) {
            return false;
          }
          const accepted = acceptedByCategory[id];
          if (
            typeof accepted === 'number' &&
            accepted < 0 &&
            overspendingByCategory[id] >= accepted
          ) {
            return false;
          }
        }
        return true;
      },
    );

    const categoriesToReturn = categories
      .filter(
        category =>
          categoryIdsToReturn.includes(category.id) && !category.is_income,
      )
      .filter(category =>
        budgetType === 'tracking'
          ? !category.hidden && !categoryGroupsById[category.group]?.hidden
          : true,
      );

    const amountsByCategory = new Map(
      categoriesToReturn.map(category => [
        category.id,
        overspendingByCategory[category.id],
      ]),
    );

    const totalAmount = Array.from(amountsByCategory.values()).reduce(
      (sum, value) => sum + value,
      0,
    );

    return {
      categories: categoriesToReturn,
      amountsByCategory,
      totalAmount,
    };
  }, [
    acceptedByCategory,
    budgetType,
    carryoverFlagByCategory,
    categories,
    categoryGroupsById,
    overspendRolloverByCategory,
    overspendingByCategory,
  ]);
}

import { useMemo } from 'react';

import { amountToInteger } from '@actual-app/core/shared/util';
import type { CategoryEntity } from '@actual-app/core/types/models';

import type { Binding } from '#spreadsheet';

import { useSheetValue } from './useSheetValue';
import { useSyncedPref } from './useSyncedPref';

type GoalBinding = Binding<'envelope-budget' | 'tracking-budget', 'goal'>;
type LongGoalBinding = Binding<
  'envelope-budget' | 'tracking-budget',
  'long-goal'
>;

export function useBudgetGoalValues(
  goal: GoalBinding,
  longGoal: LongGoalBinding,
  category?: CategoryEntity,
) {
  const storedGoal = useSheetValue<
    'envelope-budget' | 'tracking-budget',
    'goal'
  >(goal);
  const storedLongGoal = useSheetValue<
    'envelope-budget' | 'tracking-budget',
    'long-goal'
  >(longGoal);
  const [budgetType = 'envelope'] = useSyncedPref('budgetType');
  const goalDefinition = category?.goal_def;
  const categoryId = category?.id;
  const isIncome = category?.is_income;

  const trackingLongGoal = useMemo(() => {
    if (budgetType !== 'tracking' || isIncome || !goalDefinition) {
      return null;
    }

    try {
      const definitions: unknown = JSON.parse(goalDefinition);
      if (!Array.isArray(definitions)) {
        console.error('Invalid category goal_def:', categoryId);
        return null;
      }
      const definition: unknown = definitions.find(
        (item: unknown) =>
          typeof item === 'object' &&
          item !== null &&
          'type' in item &&
          item.type === 'goal' &&
          'directive' in item &&
          item.directive === 'goal',
      );
      if (
        typeof definition === 'object' &&
        definition !== null &&
        'amount' in definition &&
        typeof definition.amount === 'number' &&
        Number.isFinite(definition.amount)
      ) {
        return amountToInteger(definition.amount);
      }
      return null;
    } catch (error) {
      console.error('Failed to parse category goal_def:', error);
      return null;
    }
  }, [budgetType, categoryId, goalDefinition, isIncome]);

  return {
    goalValue: trackingLongGoal ?? storedGoal,
    longGoalValue: trackingLongGoal == null ? storedLongGoal : 1,
  };
}

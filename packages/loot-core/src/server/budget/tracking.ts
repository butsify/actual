import * as db from '#server/db';
import * as sheet from '#server/sheet';
import { resolveName } from '#server/spreadsheet/util';
// @ts-strict-ignore
import * as monthUtils from '#shared/months';
import { safeNumber } from '#shared/util';

import { createCategory as createCategoryFromBase } from './base';
import { number, sumAmounts } from './util';

export async function createCategory(cat, sheetName, prevSheetName) {
  sheet.get().createStatic(sheetName, `budget-${cat.id}`, 0);

  // This makes the app more robust by "fixing up" null budget values.
  // Those should not be allowed, but in case somehow a null value
  // ends up there, we are resilient to it. Preferrably the
  // spreadsheet would have types and be more strict about what is
  // allowed to be set.
  if (sheet.get().getCellValue(sheetName, `budget-${cat.id}`) == null) {
    sheet.get().set(resolveName(sheetName, `budget-${cat.id}`), 0);
  }

  sheet.get().createStatic(sheetName, `budget-transfer-${cat.id}`, 0);

  sheet.get().createDynamic(sheetName, `leftover-${cat.id}`, {
    initialValue: 0,
    dependencies: [
      `budget-${cat.id}`,
      `budget-transfer-${cat.id}`,
      `sum-amount-${cat.id}`,
      `${prevSheetName}!carryover-${cat.id}`,
      `${prevSheetName}!leftover-${cat.id}`,
      `overspend-rollover-cover-${cat.id}`,
    ],
    run: (
      budgeted,
      budgetTransfer,
      sumAmount,
      prevCarryover,
      prevLeftover,
      rolloverCover,
    ) => {
      if (cat.is_income) {
        return safeNumber(
          number(budgeted) -
            number(sumAmount) +
            (prevCarryover ? number(prevLeftover) : 0),
        );
      }

      return safeNumber(
        number(budgeted) +
          number(budgetTransfer) +
          number(sumAmount) +
          (prevCarryover ? number(prevLeftover) : -number(rolloverCover)),
      );
    },
  });
  sheet.get().createDynamic(sheetName, `spent-with-carryover-${cat.id}`, {
    initialValue: 0,
    dependencies: [
      `budget-${cat.id}`,
      `budget-transfer-${cat.id}`,
      `sum-amount-${cat.id}`,
      `carryover-${cat.id}`,
    ],
    // TODO: Why refresh??
    refresh: true,
    run: (budgeted, budgetTransfer, sumAmount, carryover) => {
      return carryover
        ? Math.max(
            0,
            safeNumber(
              number(budgeted) + number(budgetTransfer) + number(sumAmount),
            ),
          )
        : sumAmount;
    },
  });

  sheet.get().createStatic(sheetName, `carryover-${cat.id}`, false);
  sheet.get().createStatic(sheetName, `overspend-rollover-${cat.id}`, false);
  sheet.get().createStatic(sheetName, `overspend-accepted-${cat.id}`, 0);

  sheet.get().createDynamic(sheetName, `carryover-in-${cat.id}`, {
    initialValue: 0,
    dependencies: [
      `${prevSheetName}!carryover-${cat.id}`,
      `${prevSheetName}!leftover-${cat.id}`,
    ],
    run: (prevCarryover, prevLeftover) => {
      if (cat.is_income || !prevCarryover) {
        return 0;
      }
      return safeNumber(number(prevLeftover));
    },
  });

  sheet.get().createDynamic(sheetName, `overspend-rollover-cover-${cat.id}`, {
    initialValue: 0,
    dependencies: [
      `${prevSheetName}!overspend-rollover-${cat.id}`,
      `${prevSheetName}!leftover-${cat.id}`,
      `${prevSheetName}!carryover-${cat.id}`,
    ],
    run: (prevOverspendRollover, prevLeftover, prevCarryover) => {
      if (cat.is_income) {
        return 0;
      }
      if (prevOverspendRollover && !prevCarryover && number(prevLeftover) < 0) {
        return safeNumber(-number(prevLeftover));
      }
      return 0;
    },
  });

  sheet.get().createDynamic(sheetName, `effective-budget-${cat.id}`, {
    initialValue: 0,
    dependencies: [`budget-${cat.id}`, `budget-transfer-${cat.id}`],
    run: (budgeted, budgetTransfer) => {
      if (cat.is_income) {
        return safeNumber(number(budgeted));
      }
      return safeNumber(number(budgeted) + number(budgetTransfer));
    },
  });

  // Fork extension: track rollover amounts entering from M-1 and leaving to M+1
  // so adjusted-saved aligns monthly savings with both permanent rollover (→)
  // and one-month overspending rollover (→|). By construction,
  // rollover-in(M+1) === rollover-out(M) for every category.
  sheet.get().createDynamic(sheetName, `rollover-in-${cat.id}`, {
    initialValue: 0,
    dependencies: [
      `${prevSheetName}!carryover-${cat.id}`,
      `${prevSheetName}!overspend-rollover-${cat.id}`,
      `${prevSheetName}!leftover-${cat.id}`,
    ],
    run: (prevCarryover, prevOverspendRollover, prevLeftover) => {
      if (cat.is_income) {
        return 0;
      }
      const leftoverVal = number(prevLeftover);
      if (prevCarryover) {
        return safeNumber(leftoverVal);
      }
      if (prevOverspendRollover && leftoverVal < 0) {
        return safeNumber(leftoverVal);
      }
      return 0;
    },
  });

  sheet.get().createDynamic(sheetName, `rollover-out-${cat.id}`, {
    initialValue: 0,
    dependencies: [
      `carryover-${cat.id}`,
      `overspend-rollover-${cat.id}`,
      `leftover-${cat.id}`,
    ],
    run: (carryover, overspendRollover, leftover) => {
      if (cat.is_income) {
        return 0;
      }
      const leftoverVal = number(leftover);
      if (carryover) {
        return safeNumber(leftoverVal);
      }
      if (overspendRollover && leftoverVal < 0) {
        return safeNumber(leftoverVal);
      }
      return 0;
    },
  });
}

export function createCategoryGroup(group, sheetName) {
  // different sum amount dependencies
  sheet.get().createDynamic(sheetName, 'group-sum-amount-' + group.id, {
    initialValue: 0,
    dependencies: group.categories
      .filter(cat => !cat.hidden)
      .map(cat => `sum-amount-${cat.id}`),
    run: sumAmounts,
  });
  sheet.get().createDynamic(sheetName, 'group-budget-' + group.id, {
    initialValue: 0,
    dependencies: group.categories
      .filter(cat => !cat.hidden)
      .map(cat => `effective-budget-${cat.id}`),
    run: sumAmounts,
  });
  sheet.get().createDynamic(sheetName, 'group-leftover-' + group.id, {
    initialValue: 0,
    dependencies: group.categories
      .filter(cat => !cat.hidden)
      .map(cat => `leftover-${cat.id}`),
    run: sumAmounts,
  });
  sheet.get().createDynamic(sheetName, 'group-rollover-in-' + group.id, {
    initialValue: 0,
    dependencies: group.categories
      .filter(cat => !cat.hidden)
      .map(cat => `rollover-in-${cat.id}`),
    run: sumAmounts,
  });
  sheet.get().createDynamic(sheetName, 'group-rollover-out-' + group.id, {
    initialValue: 0,
    dependencies: group.categories
      .filter(cat => !cat.hidden)
      .map(cat => `rollover-out-${cat.id}`),
    run: sumAmounts,
  });
}

export function createSummary(groups, sheetName) {
  const incomeGroup = groups.filter(group => group.is_income)[0];
  const expenseGroups = groups.filter(
    group => !group.is_income && !group.hidden,
  );

  sheet.get().createDynamic(sheetName, 'total-budgeted', {
    initialValue: 0,
    dependencies: expenseGroups.map(group => `group-budget-${group.id}`),
    run: sumAmounts,
  });

  sheet.get().createDynamic(sheetName, 'total-spent', {
    initialValue: 0,
    refresh: true,
    dependencies: expenseGroups.map(group => `group-sum-amount-${group.id}`),
    run: sumAmounts,
  });

  sheet.get().createDynamic(sheetName, 'total-income', {
    initialValue: 0,
    dependencies: [`group-sum-amount-${incomeGroup.id}`],
    run: amount => amount,
  });

  sheet.get().createDynamic(sheetName, 'total-leftover', {
    initialValue: 0,
    dependencies: expenseGroups.map(g => `group-leftover-${g.id}`),
    run: sumAmounts,
  });

  sheet.get().createDynamic(sheetName, 'total-budget-income', {
    initialValue: 0,
    dependencies: [`group-budget-${incomeGroup.id}`],
    run: amount => amount,
  });

  sheet.get().createDynamic(sheetName, 'total-saved', {
    initialValue: 0,
    dependencies: ['total-budget-income', 'total-budgeted'],
    run: (income, budgeted) => {
      return income - budgeted;
    },
  });

  sheet.get().createDynamic(sheetName, 'real-saved', {
    initialValue: 0,
    dependencies: ['total-income', 'total-spent'],
    run: (income, spent) => {
      return safeNumber(income - -spent);
    },
  });

  sheet.get().createDynamic(sheetName, 'total-rollover-in', {
    initialValue: 0,
    dependencies: expenseGroups.map(g => `group-rollover-in-${g.id}`),
    run: sumAmounts,
  });

  sheet.get().createDynamic(sheetName, 'total-rollover-out', {
    initialValue: 0,
    dependencies: expenseGroups.map(g => `group-rollover-out-${g.id}`),
    run: sumAmounts,
  });

  sheet.get().createDynamic(sheetName, 'adjusted-saved', {
    initialValue: 0,
    dependencies: ['real-saved', 'total-rollover-in', 'total-rollover-out'],
    run: (realSaved, rolloverIn, rolloverOut) => {
      return safeNumber(
        number(realSaved) + number(rolloverIn) - number(rolloverOut),
      );
    },
  });
}

export function handleCategoryChange(months, oldValue, newValue) {
  function addDeps(sheetName, groupId, catId) {
    sheet
      .get()
      .addDependencies(sheetName, `group-sum-amount-${groupId}`, [
        `sum-amount-${catId}`,
      ]);
    sheet
      .get()
      .addDependencies(sheetName, `group-budget-${groupId}`, [
        `effective-budget-${catId}`,
      ]);
    sheet
      .get()
      .addDependencies(sheetName, `group-leftover-${groupId}`, [
        `leftover-${catId}`,
      ]);
    sheet
      .get()
      .addDependencies(sheetName, `group-rollover-in-${groupId}`, [
        `rollover-in-${catId}`,
      ]);
    sheet
      .get()
      .addDependencies(sheetName, `group-rollover-out-${groupId}`, [
        `rollover-out-${catId}`,
      ]);
  }

  function removeDeps(sheetName, groupId, catId) {
    sheet
      .get()
      .removeDependencies(sheetName, `group-sum-amount-${groupId}`, [
        `sum-amount-${catId}`,
      ]);
    sheet
      .get()
      .removeDependencies(sheetName, `group-budget-${groupId}`, [
        `effective-budget-${catId}`,
      ]);
    sheet
      .get()
      .removeDependencies(sheetName, `group-leftover-${groupId}`, [
        `leftover-${catId}`,
      ]);
    sheet
      .get()
      .removeDependencies(sheetName, `group-rollover-in-${groupId}`, [
        `rollover-in-${catId}`,
      ]);
    sheet
      .get()
      .removeDependencies(sheetName, `group-rollover-out-${groupId}`, [
        `rollover-out-${catId}`,
      ]);
  }

  if (oldValue && oldValue.tombstone === 0 && newValue.tombstone === 1) {
    const id = newValue.id;
    const groupId = newValue.cat_group;

    months.forEach(month => {
      const sheetName = monthUtils.sheetForMonth(month);
      removeDeps(sheetName, groupId, id);
    });
  } else if (
    newValue.tombstone === 0 &&
    (!oldValue || oldValue.tombstone === 1)
  ) {
    months.forEach(month => {
      const prevMonth = monthUtils.prevMonth(month);
      const prevSheetName = monthUtils.sheetForMonth(prevMonth);
      const sheetName = monthUtils.sheetForMonth(month);
      const { start, end } = monthUtils.bounds(month);

      createCategoryFromBase(newValue, sheetName, prevSheetName, start, end);

      const id = newValue.id;
      const groupId = newValue.cat_group;

      addDeps(sheetName, groupId, id);
    });
  } else if (oldValue && oldValue.cat_group !== newValue.cat_group) {
    // The category moved so we need to update the dependencies
    const id = newValue.id;

    months.forEach(month => {
      const sheetName = monthUtils.sheetForMonth(month);
      removeDeps(sheetName, oldValue.cat_group, id);
      addDeps(sheetName, newValue.cat_group, id);
    });
  } else if (oldValue && oldValue.hidden !== newValue.hidden) {
    const id = newValue.id;
    const groupId = newValue.cat_group;

    months.forEach(month => {
      const sheetName = monthUtils.sheetForMonth(month);
      if (newValue.hidden) {
        removeDeps(sheetName, groupId, id);
      } else {
        addDeps(sheetName, groupId, id);
      }
    });
  }
}

export function handleCategoryGroupChange(months, oldValue, newValue) {
  function addDeps(sheetName, groupId) {
    sheet
      .get()
      .addDependencies(sheetName, 'total-budgeted', [
        `group-budget-${groupId}`,
      ]);
    sheet
      .get()
      .addDependencies(sheetName, 'total-spent', [
        `group-sum-amount-${groupId}`,
      ]);
    sheet
      .get()
      .addDependencies(sheetName, 'total-leftover', [
        `group-leftover-${groupId}`,
      ]);
    sheet
      .get()
      .addDependencies(sheetName, 'total-rollover-in', [
        `group-rollover-in-${groupId}`,
      ]);
    sheet
      .get()
      .addDependencies(sheetName, 'total-rollover-out', [
        `group-rollover-out-${groupId}`,
      ]);
  }

  function removeDeps(sheetName, groupId) {
    sheet
      .get()
      .removeDependencies(sheetName, 'total-budgeted', [
        `group-budget-${groupId}`,
      ]);
    sheet
      .get()
      .removeDependencies(sheetName, 'total-spent', [
        `group-sum-amount-${groupId}`,
      ]);
    sheet
      .get()
      .removeDependencies(sheetName, 'total-leftover', [
        `group-leftover-${groupId}`,
      ]);
    sheet
      .get()
      .removeDependencies(sheetName, 'total-rollover-in', [
        `group-rollover-in-${groupId}`,
      ]);
    sheet
      .get()
      .removeDependencies(sheetName, 'total-rollover-out', [
        `group-rollover-out-${groupId}`,
      ]);
  }

  if (newValue.tombstone === 1 && oldValue && oldValue.tombstone === 0) {
    const id = newValue.id;
    months.forEach(month => {
      const sheetName = monthUtils.sheetForMonth(month);
      removeDeps(sheetName, id);
    });
  } else if (
    newValue.tombstone === 0 &&
    (!oldValue || oldValue.tombstone === 1)
  ) {
    const group = newValue;

    months.forEach(month => {
      const sheetName = monthUtils.sheetForMonth(month);

      // Dirty, dirty hack. These functions should not be async, but this is
      // OK because we're leveraging the sync nature of queries. Ideally we
      // wouldn't be querying here. But I think we have to. At least for now
      // we do
      const categories = db.runQuery(
        'SELECT * FROM categories WHERE tombstone = 0 AND cat_group = ?',
        [group.id],
        true,
      );
      createCategoryGroup({ ...group, categories }, sheetName);

      addDeps(sheetName, group.id);
    });
  } else if (oldValue && oldValue.hidden !== newValue.hidden) {
    const group = newValue;

    months.forEach(month => {
      const sheetName = monthUtils.sheetForMonth(month);
      if (newValue.hidden) {
        removeDeps(sheetName, group.id);
      } else {
        addDeps(sheetName, group.id);
      }
    });
  }
}

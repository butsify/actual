import * as monthUtils from '@actual-app/core/shared/months';
import {
  budgetTransfersPrefKey,
  computeTransferDeltas,
  parseBudgetTransfersPrefId,
  parseTrackingBudgetTransfers,
  serializeTrackingBudgetTransfers,
} from '@actual-app/core/shared/tracking-transfers';

import * as db from '#server/db';
import * as sheet from '#server/sheet';
import { Spreadsheet } from '#server/spreadsheet/spreadsheet';
import * as sync from '#server/sync';

import * as actions from './actions';
import { triggerBudgetChanges } from './base';
import * as trackingBudget from './tracking';
import {
  overspendAcceptedPrefKey,
  overspendRolloverPrefKey,
} from './tracking-overspend';

describe('tracking-transfers helpers', () => {
  it('builds and parses monthly transfer preference keys', () => {
    const key = budgetTransfersPrefKey('2026-12');
    expect(key).toBe('tracking-budget-transfers-2026-12');
    expect(parseBudgetTransfersPrefId(key)).toBe('2026-12');
    expect(
      parseBudgetTransfersPrefId('tracking-budget-transfers-bad'),
    ).toBeNull();
    expect(parseBudgetTransfersPrefId('budgetType')).toBeNull();
  });

  it('parses valid transfers and filters malformed entries', () => {
    const raw = JSON.stringify([
      { id: 't1', from: 'clothing', to: 'food', amount: 5000, createdAt: 1 },
      { id: 't2', from: 'food', to: 'food', amount: 100, createdAt: 2 },
      { id: 't3', from: 'clothing', to: 'food', amount: -50, createdAt: 3 },
      { id: 't4', from: 'clothing', to: 'food', amount: 12.5, createdAt: 4 },
      { id: '', from: 'a', to: 'b', amount: 100, createdAt: 5 },
      null,
    ]);
    expect(parseTrackingBudgetTransfers(raw)).toEqual([
      { id: 't1', from: 'clothing', to: 'food', amount: 5000, createdAt: 1 },
    ]);
    expect(parseTrackingBudgetTransfers('not-json')).toEqual([]);
    expect(parseTrackingBudgetTransfers('')).toEqual([]);
    expect(serializeTrackingBudgetTransfers([])).toBe('');
  });

  it('computes net deltas and drops offsetting zero entries', () => {
    const deltas = computeTransferDeltas([
      { id: 't1', from: 'a', to: 'b', amount: 5000, createdAt: 1 },
      { id: 't2', from: 'b', to: 'a', amount: 5000, createdAt: 2 },
      { id: 't3', from: 'a', to: 'c', amount: 2500, createdAt: 3 },
    ]);
    expect(deltas.get('a')).toBe(-2500);
    expect(deltas.get('c')).toBe(2500);
    expect(deltas.has('b')).toBe(false);
  });
});

describe('tracking spreadsheet budget transfers', () => {
  let spreadsheet: Spreadsheet;

  const incomeCategory = { id: 'salary', is_income: 1, hidden: 0 };
  const foodCategory = { id: 'food', is_income: 0, hidden: 0 };
  const clothingCategory = { id: 'clothing', is_income: 0, hidden: 0 };
  const incomeGroup = {
    id: 'inc-group',
    is_income: 1,
    hidden: 0,
    categories: [incomeCategory],
  };
  const expenseGroup = {
    id: 'exp-group',
    is_income: 0,
    hidden: 0,
    categories: [foodCategory, clothingCategory],
  };
  const groups = [incomeGroup, expenseGroup];

  async function flush() {
    await new Promise<void>(resolve => spreadsheet.onFinish(() => resolve()));
  }

  beforeEach(async () => {
    spreadsheet = new Spreadsheet();
    vi.spyOn(sheet, 'get').mockReturnValue(spreadsheet);
    vi.spyOn(sheet, 'getCell').mockImplementation((sheetName, name) =>
      spreadsheet._getNode(`${sheetName}!${name}`),
    );
    spreadsheet.setMeta({
      createdMonths: new Set(['2026-12']),
      budgetType: 'tracking',
    });

    for (const month of ['2026-11', '2026-12']) {
      const sheetName = monthUtils.sheetForMonth(month);
      const prevSheetName = monthUtils.sheetForMonth(
        monthUtils.prevMonth(month),
      );
      spreadsheet.create(`${sheetName}!sum-amount-salary`, 200000);
      spreadsheet.create(`${sheetName}!sum-amount-food`, 0);
      spreadsheet.create(`${sheetName}!sum-amount-clothing`, 0);
      await trackingBudget.createCategory(
        incomeCategory,
        sheetName,
        prevSheetName,
      );
      await trackingBudget.createCategory(
        foodCategory,
        sheetName,
        prevSheetName,
      );
      await trackingBudget.createCategory(
        clothingCategory,
        sheetName,
        prevSheetName,
      );
      trackingBudget.createCategoryGroup(incomeGroup, sheetName);
      trackingBudget.createCategoryGroup(expenseGroup, sheetName);
      trackingBudget.createSummary(groups, sheetName);
    }

    spreadsheet.set('budget202612!budget-salary', 200000);
    spreadsheet.set('budget202612!budget-food', 30000);
    spreadsheet.set('budget202612!sum-amount-food', -35000);
    spreadsheet.set('budget202612!budget-clothing', 20000);
    spreadsheet.set('budget202612!sum-amount-clothing', -8000);
    await flush();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('updates leftover and effective-budget while keeping base budget and total-saved unchanged', async () => {
    vi.spyOn(actions, 'getBudgetTable').mockReturnValue('reflect_budgets');

    expect(spreadsheet.getCellValue('budget202612', 'leftover-food')).toBe(
      -5000,
    );
    expect(spreadsheet.getCellValue('budget202612', 'leftover-clothing')).toBe(
      12000,
    );
    expect(spreadsheet.getCellValue('budget202612', 'total-budgeted')).toBe(
      50000,
    );
    expect(spreadsheet.getCellValue('budget202612', 'total-saved')).toBe(
      150000,
    );

    const key = budgetTransfersPrefKey('2026-12');
    const serialized = serializeTrackingBudgetTransfers([
      { id: 'tr-1', from: 'clothing', to: 'food', amount: 5000, createdAt: 1 },
    ]);

    triggerBudgetChanges(
      new Map(),
      new Map([
        ['preferences', new Map([[key, { id: key, value: serialized }]])],
      ]),
    );
    await flush();

    // Base budgets stay untouched
    expect(spreadsheet.getCellValue('budget202612', 'budget-clothing')).toBe(
      20000,
    );
    expect(spreadsheet.getCellValue('budget202612', 'budget-food')).toBe(30000);

    // Effective budgets and leftovers shift cleanly
    expect(
      spreadsheet.getCellValue('budget202612', 'budget-transfer-clothing'),
    ).toBe(-5000);
    expect(
      spreadsheet.getCellValue('budget202612', 'budget-transfer-food'),
    ).toBe(5000);
    expect(
      spreadsheet.getCellValue('budget202612', 'effective-budget-clothing'),
    ).toBe(15000);
    expect(
      spreadsheet.getCellValue('budget202612', 'effective-budget-food'),
    ).toBe(35000);
    expect(spreadsheet.getCellValue('budget202612', 'leftover-clothing')).toBe(
      7000,
    );
    expect(spreadsheet.getCellValue('budget202612', 'leftover-food')).toBe(0);

    // Totals stay invariant
    expect(spreadsheet.getCellValue('budget202612', 'total-budgeted')).toBe(
      50000,
    );
    expect(spreadsheet.getCellValue('budget202612', 'total-saved')).toBe(
      150000,
    );

    // Clearing without oldValue still resets stale non-zero cells back to 0
    triggerBudgetChanges(
      new Map(),
      new Map([['preferences', new Map([[key, { id: key, value: '' }]])]]),
    );
    await flush();

    expect(
      spreadsheet.getCellValue('budget202612', 'budget-transfer-clothing'),
    ).toBe(0);
    expect(
      spreadsheet.getCellValue('budget202612', 'budget-transfer-food'),
    ).toBe(0);
    expect(spreadsheet.getCellValue('budget202612', 'leftover-clothing')).toBe(
      12000,
    );
    expect(spreadsheet.getCellValue('budget202612', 'leftover-food')).toBe(
      -5000,
    );
  });

  it('caps addTrackingBudgetTransfer strictly at source balance and clears stale overspend markers', async () => {
    const prefStore = new Map<string, string>([
      [overspendAcceptedPrefKey('2026-12', 'food'), '-5000'],
      [overspendRolloverPrefKey('2026-12', 'food'), '1'],
    ]);

    vi.spyOn(sync, 'batchMessages').mockImplementation(async fn => {
      await fn();
    });
    vi.spyOn(db, 'firstSync').mockImplementation((sql: string, params = []) => {
      if (sql.includes('FROM categories')) {
        const id = String(params[0]);
        if (id === 'food' || id === 'clothing') {
          return { id };
        }
        return null;
      }
      if (sql.includes('FROM preferences')) {
        const id = String(params[0]);
        if (id === 'budgetType') {
          return { value: 'tracking' };
        }
        return prefStore.has(id) ? { id, value: prefStore.get(id)! } : null;
      }
      return null;
    });
    vi.spyOn(db, 'update').mockImplementation(async (_table, row) => {
      const { id, value } = row as { id: string; value: string };
      prefStore.set(id, value);
    });

    // Clothing only has 12000 available -> requesting 20000 clamps to 12000
    const result = await actions.addTrackingBudgetTransfer({
      month: '2026-12',
      from: 'clothing',
      to: 'food',
      amount: 20000,
    });
    expect(result).not.toBeNull();
    expect(result?.amount).toBe(12000);

    // Overspending on food (-5000) is now fully covered (+12000 >= 0) -> markers cleared
    expect(prefStore.get(overspendAcceptedPrefKey('2026-12', 'food'))).toBe('');
    expect(prefStore.get(overspendRolloverPrefKey('2026-12', 'food'))).toBe('');

    // Attempting to transfer from overspent category returns null
    const blocked = await actions.addTrackingBudgetTransfer({
      month: '2026-12',
      from: 'food',
      to: 'clothing',
      amount: 1000,
    });
    expect(blocked).toBeNull();

    // Income / hidden / unknown categories are rejected
    await expect(
      actions.addTrackingBudgetTransfer({
        month: '2026-12',
        from: 'salary',
        to: 'food',
        amount: 1000,
      }),
    ).rejects.toThrow(/Invalid source category/);

    await expect(
      actions.addTrackingBudgetTransfer({
        month: '2026-12',
        from: 'clothing',
        to: 'clothing',
        amount: 1000,
      }),
    ).rejects.toThrow(/distinct/);

    // Removing the transfer clears the preference key cleanly
    await actions.removeTrackingBudgetTransfer({
      month: '2026-12',
      id: result!.id,
    });
    expect(prefStore.get(budgetTransfersPrefKey('2026-12'))).toBe('');
  });
});

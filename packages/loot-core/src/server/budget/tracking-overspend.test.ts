import * as monthUtils from '@actual-app/core/shared/months';

import * as sheet from '#server/sheet';
import { Spreadsheet } from '#server/spreadsheet/spreadsheet';

import * as actions from './actions';
import { triggerBudgetChanges } from './base';
import * as trackingBudget from './tracking';
import {
  isOverspendRolloverValue,
  overspendAcceptedPrefKey,
  overspendRolloverPrefKey,
  parseAcceptedAmount,
  parseTrackingOverspendPrefId,
} from './tracking-overspend';

describe('tracking-overspend helpers', () => {
  it('builds and parses rollover and accepted preference keys', () => {
    const rolloverKey = overspendRolloverPrefKey('2026-12', 'cat-abc-123');
    expect(rolloverKey).toBe('tracking-overspend-rollover-2026-12-cat-abc-123');
    expect(parseTrackingOverspendPrefId(rolloverKey)).toEqual({
      kind: 'rollover',
      month: '2026-12',
      categoryId: 'cat-abc-123',
    });

    const acceptedKey = overspendAcceptedPrefKey('2026-12', 'cat-abc-123');
    expect(acceptedKey).toBe('tracking-overspend-accepted-2026-12-cat-abc-123');
    expect(parseTrackingOverspendPrefId(acceptedKey)).toEqual({
      kind: 'accepted',
      month: '2026-12',
      categoryId: 'cat-abc-123',
    });

    expect(parseTrackingOverspendPrefId('budgetType')).toBeNull();
    expect(
      parseTrackingOverspendPrefId('tracking-overspend-rollover-bad'),
    ).toBeNull();
  });

  it('parses only strictly negative integers as accepted amounts', () => {
    expect(parseAcceptedAmount('-42143')).toBe(-42143);
    expect(parseAcceptedAmount(-42143)).toBe(-42143);
    expect(parseAcceptedAmount('0')).toBeNull();
    expect(parseAcceptedAmount('100')).toBeNull();
    expect(parseAcceptedAmount('')).toBeNull();
    expect(parseAcceptedAmount('abc')).toBeNull();
    expect(parseAcceptedAmount(null)).toBeNull();
    expect(isOverspendRolloverValue('1')).toBe(true);
    expect(isOverspendRolloverValue(true)).toBe(true);
    expect(isOverspendRolloverValue('')).toBe(false);
    expect(isOverspendRolloverValue('0')).toBe(false);
  });
});

describe('tracking spreadsheet one-month overspending rollover', () => {
  let spreadsheet: Spreadsheet;

  const incomeCategory = { id: 'salary', is_income: 1, hidden: 0 };
  const expenseCategory = { id: 'food', is_income: 0, hidden: 0 };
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
    categories: [expenseCategory],
  };
  const groups = [incomeGroup, expenseGroup];

  async function flush() {
    await new Promise<void>(resolve => spreadsheet.onFinish(() => resolve()));
  }

  beforeEach(async () => {
    spreadsheet = new Spreadsheet();
    vi.spyOn(sheet, 'get').mockReturnValue(spreadsheet);

    for (const month of ['2026-11', '2026-12', '2027-01', '2027-02']) {
      const sheetName = monthUtils.sheetForMonth(month);
      const prevSheetName = monthUtils.sheetForMonth(
        monthUtils.prevMonth(month),
      );
      spreadsheet.create(`${sheetName}!sum-amount-salary`, 200000);
      spreadsheet.create(`${sheetName}!sum-amount-food`, 0);
      await trackingBudget.createCategory(
        incomeCategory,
        sheetName,
        prevSheetName,
      );
      await trackingBudget.createCategory(
        expenseCategory,
        sheetName,
        prevSheetName,
      );
      trackingBudget.createCategoryGroup(incomeGroup, sheetName);
      trackingBudget.createCategoryGroup(expenseGroup, sheetName);
      trackingBudget.createSummary(groups, sheetName);
    }

    // Set base budgets across months
    spreadsheet.set('budget202612!budget-salary', 200000);
    spreadsheet.set('budget202612!budget-food', 30000);
    spreadsheet.set('budget202612!sum-amount-food', -72143);

    spreadsheet.set('budget202701!budget-salary', 200000);
    spreadsheet.set('budget202701!budget-food', 30000);

    spreadsheet.set('budget202702!budget-salary', 200000);
    spreadsheet.set('budget202702!budget-food', 30000);
    await flush();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('reduces leftover only in M+1 without inflating effective budget or planned savings', async () => {
    expect(spreadsheet.getCellValue('budget202612', 'leftover-food')).toBe(
      -42143,
    );
    expect(
      spreadsheet.getCellValue('budget202701', 'effective-budget-food'),
    ).toBe(30000);
    expect(spreadsheet.getCellValue('budget202701', 'total-saved')).toBe(
      170000,
    );

    // Enable Option A in December
    spreadsheet.set('budget202612!overspend-rollover-food', true);
    await flush();

    expect(
      spreadsheet.getCellValue('budget202701', 'overspend-rollover-cover-food'),
    ).toBe(42143);
    expect(spreadsheet.getCellValue('budget202701', 'budget-food')).toBe(30000);
    expect(
      spreadsheet.getCellValue('budget202701', 'effective-budget-food'),
    ).toBe(30000);
    expect(
      spreadsheet.getCellValue('budget202701', 'group-budget-exp-group'),
    ).toBe(30000);
    expect(spreadsheet.getCellValue('budget202701', 'total-budgeted')).toBe(
      30000,
    );
    expect(spreadsheet.getCellValue('budget202701', 'total-saved')).toBe(
      170000,
    );
    expect(spreadsheet.getCellValue('budget202701', 'leftover-food')).toBe(
      30000 - 42143,
    );

    // Does NOT propagate to M+2
    expect(
      spreadsheet.getCellValue('budget202702', 'overspend-rollover-cover-food'),
    ).toBe(0);
    expect(
      spreadsheet.getCellValue('budget202702', 'effective-budget-food'),
    ).toBe(30000);
    expect(spreadsheet.getCellValue('budget202702', 'total-saved')).toBe(
      170000,
    );
    expect(spreadsheet.getCellValue('budget202702', 'leftover-food')).toBe(
      30000,
    );

    // Changing January's base budget keeps the subtracted cover intact
    spreadsheet.set('budget202701!budget-food', 40000);
    await flush();
    expect(
      spreadsheet.getCellValue('budget202701', 'effective-budget-food'),
    ).toBe(40000);
    expect(spreadsheet.getCellValue('budget202701', 'leftover-food')).toBe(
      40000 - 42143,
    );

    // Late transaction in December updates January cover and leftover dynamically
    spreadsheet.set('budget202612!sum-amount-food', -74143);
    await flush();
    expect(
      spreadsheet.getCellValue('budget202701', 'overspend-rollover-cover-food'),
    ).toBe(44143);
    expect(
      spreadsheet.getCellValue('budget202701', 'effective-budget-food'),
    ).toBe(40000);
    expect(spreadsheet.getCellValue('budget202701', 'leftover-food')).toBe(
      40000 - 44143,
    );

    // Refund in December turns balance positive -> cover drops to 0
    spreadsheet.set('budget202612!sum-amount-food', -20000);
    await flush();
    expect(
      spreadsheet.getCellValue('budget202701', 'overspend-rollover-cover-food'),
    ).toBe(0);
    expect(
      spreadsheet.getCellValue('budget202701', 'effective-budget-food'),
    ).toBe(40000);
    expect(spreadsheet.getCellValue('budget202701', 'leftover-food')).toBe(
      40000,
    );

    // Back to overspent, then removing Option A clears cover and restores leftover
    spreadsheet.set('budget202612!sum-amount-food', -72143);
    await flush();
    expect(
      spreadsheet.getCellValue('budget202701', 'overspend-rollover-cover-food'),
    ).toBe(42143);
    expect(spreadsheet.getCellValue('budget202701', 'leftover-food')).toBe(
      40000 - 42143,
    );

    spreadsheet.set('budget202612!overspend-rollover-food', false);
    await flush();
    expect(
      spreadsheet.getCellValue('budget202701', 'overspend-rollover-cover-food'),
    ).toBe(0);
    expect(
      spreadsheet.getCellValue('budget202701', 'effective-budget-food'),
    ).toBe(40000);
    expect(spreadsheet.getCellValue('budget202701', 'leftover-food')).toBe(
      40000,
    );
  });

  it('ignores one-month overspend rollover when permanent carryover is enabled', async () => {
    spreadsheet.set('budget202612!overspend-rollover-food', true);
    spreadsheet.set('budget202612!carryover-food', true);
    await flush();

    expect(
      spreadsheet.getCellValue('budget202701', 'overspend-rollover-cover-food'),
    ).toBe(0);
    expect(spreadsheet.getCellValue('budget202701', 'leftover-food')).toBe(
      30000 - 42143,
    );
  });

  it('updates tracking overspend cells live when preferences sync', async () => {
    spreadsheet.setMeta({
      createdMonths: new Set(['2026-12', '2027-01']),
      budgetType: 'tracking',
    });
    vi.spyOn(actions, 'getBudgetTable').mockReturnValue('reflect_budgets');

    const rolloverKey = overspendRolloverPrefKey('2026-12', 'food');
    const acceptedKey = overspendAcceptedPrefKey('2026-12', 'food');

    triggerBudgetChanges(
      new Map(),
      new Map([
        [
          'preferences',
          new Map([
            [rolloverKey, { id: rolloverKey, value: '1' }],
            [acceptedKey, { id: acceptedKey, value: '-42143' }],
          ]),
        ],
      ]),
    );
    await flush();

    expect(
      spreadsheet.getCellValue('budget202612', 'overspend-rollover-food'),
    ).toBe(true);
    expect(
      spreadsheet.getCellValue('budget202612', 'overspend-accepted-food'),
    ).toBe(-42143);
    expect(
      spreadsheet.getCellValue('budget202701', 'overspend-rollover-cover-food'),
    ).toBe(42143);
    expect(
      spreadsheet.getCellValue('budget202701', 'effective-budget-food'),
    ).toBe(30000);
    expect(spreadsheet.getCellValue('budget202701', 'leftover-food')).toBe(
      30000 - 42143,
    );

    triggerBudgetChanges(
      new Map(),
      new Map([
        [
          'preferences',
          new Map([
            [rolloverKey, { id: rolloverKey, value: '' }],
            [acceptedKey, { id: acceptedKey, value: '' }],
          ]),
        ],
      ]),
    );
    await flush();

    expect(
      spreadsheet.getCellValue('budget202612', 'overspend-rollover-food'),
    ).toBe(false);
    expect(
      spreadsheet.getCellValue('budget202612', 'overspend-accepted-food'),
    ).toBe(0);
    expect(
      spreadsheet.getCellValue('budget202701', 'overspend-rollover-cover-food'),
    ).toBe(0);
    expect(
      spreadsheet.getCellValue('budget202701', 'effective-budget-food'),
    ).toBe(30000);
    expect(spreadsheet.getCellValue('budget202701', 'leftover-food')).toBe(
      30000,
    );
  });
});

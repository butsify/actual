import * as monthUtils from '@actual-app/core/shared/months';

import * as sheet from '#server/sheet';
import { Spreadsheet } from '#server/spreadsheet/spreadsheet';

import * as trackingBudget from './tracking';

describe('tracking spreadsheet rollover-adjusted savings', () => {
  let spreadsheet: Spreadsheet;

  const incomeCategory = { id: 'salary', is_income: 1, hidden: 0 };
  const cardCategory = { id: 'card', is_income: 0, hidden: 0 };
  const shoppingCategory = { id: 'shopping', is_income: 0, hidden: 0 };
  const hiddenCategory = { id: 'hidden-cat', is_income: 0, hidden: 1 };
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
    categories: [cardCategory, shoppingCategory, hiddenCategory],
  };
  const groups = [incomeGroup, expenseGroup];

  async function flush() {
    await new Promise<void>(resolve => spreadsheet.onFinish(() => resolve()));
  }

  beforeEach(async () => {
    spreadsheet = new Spreadsheet();
    vi.spyOn(sheet, 'get').mockReturnValue(spreadsheet);

    for (const month of ['2026-10', '2026-11', '2026-12', '2027-01']) {
      const sheetName = monthUtils.sheetForMonth(month);
      const prevSheetName = monthUtils.sheetForMonth(
        monthUtils.prevMonth(month),
      );
      spreadsheet.create(`${sheetName}!sum-amount-salary`, 0);
      spreadsheet.create(`${sheetName}!sum-amount-card`, 0);
      spreadsheet.create(`${sheetName}!sum-amount-shopping`, 0);
      spreadsheet.create(`${sheetName}!sum-amount-hidden-cat`, 0);
      for (const cat of [
        incomeCategory,
        cardCategory,
        shoppingCategory,
        hiddenCategory,
      ]) {
        await trackingBudget.createCategory(cat, sheetName, prevSheetName);
      }
      trackingBudget.createCategoryGroup(incomeGroup, sheetName);
      trackingBudget.createCategoryGroup(expenseGroup, sheetName);
      trackingBudget.createSummary(groups, sheetName);
    }
    await flush();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('matches Tobias scenario: permanent rollover (→) + one-month overspend rollover (→|)', async () => {
    // November: Income 3000, Card budgeted 2000 (not spent, permanent rollover →)
    spreadsheet.set('budget202611!budget-salary', 300000);
    spreadsheet.set('budget202611!sum-amount-salary', 300000);
    spreadsheet.set('budget202611!budget-card', 200000);
    spreadsheet.set('budget202611!carryover-card', true);

    // December: Income 3000, Card spent 2000 (from Nov rollover), Shopping budgeted 500 & spent 1004.88 (→| to Jan)
    spreadsheet.set('budget202612!budget-salary', 300000);
    spreadsheet.set('budget202612!sum-amount-salary', 300000);
    spreadsheet.set('budget202612!budget-card', 0);
    spreadsheet.set('budget202612!sum-amount-card', -200000);
    spreadsheet.set('budget202612!carryover-card', true);
    spreadsheet.set('budget202612!budget-shopping', 50000);
    spreadsheet.set('budget202612!sum-amount-shopping', -100488);
    spreadsheet.set('budget202612!overspend-rollover-shopping', true);

    // January: Income 3000, Shopping budgeted 500 (effective = 1004.88 due to →|), spent 500 (on budget!)
    spreadsheet.set('budget202701!budget-salary', 300000);
    spreadsheet.set('budget202701!sum-amount-salary', 300000);
    spreadsheet.set('budget202701!budget-shopping', 50000);
    spreadsheet.set('budget202701!sum-amount-shopping', -50000);

    await flush();

    // November: raw cashflow is +3000, but 2000 is reserved in Card rollover -> adjusted = +1000 (= total-saved!)
    expect(spreadsheet.getCellValue('budget202611', 'real-saved')).toBe(300000);
    expect(spreadsheet.getCellValue('budget202611', 'total-rollover-out')).toBe(
      200000,
    );
    expect(spreadsheet.getCellValue('budget202611', 'adjusted-saved')).toBe(
      100000,
    );
    expect(spreadsheet.getCellValue('budget202611', 'total-saved')).toBe(
      100000,
    );

    // December: raw cashflow is 3000 - 2000 - 1004.88 = -4.88
    // +2000 from Nov Card rollover, -(-504.88) shifted to Jan = +2500 (= budgeted 3000 - 500!)
    expect(spreadsheet.getCellValue('budget202612', 'real-saved')).toBe(-488);
    expect(spreadsheet.getCellValue('budget202612', 'total-rollover-in')).toBe(
      200000,
    );
    expect(spreadsheet.getCellValue('budget202612', 'total-rollover-out')).toBe(
      -50488,
    );
    expect(spreadsheet.getCellValue('budget202612', 'adjusted-saved')).toBe(
      250000,
    );
    expect(spreadsheet.getCellValue('budget202612', 'total-saved')).toBe(
      250000,
    );

    // January: raw cashflow is 3000 - 500 = +2500
    // -504.88 inherited from Dec Shopping →| -> adjusted = +1995.12 (= total-saved!)
    expect(spreadsheet.getCellValue('budget202701', 'real-saved')).toBe(250000);
    expect(spreadsheet.getCellValue('budget202701', 'total-rollover-in')).toBe(
      -50488,
    );
    expect(spreadsheet.getCellValue('budget202701', 'total-rollover-out')).toBe(
      0,
    );
    expect(spreadsheet.getCellValue('budget202701', 'adjusted-saved')).toBe(
      199512,
    );
    expect(spreadsheet.getCellValue('budget202701', 'total-saved')).toBe(
      199512,
    );

    // Exact telescoping invariant across Nov + Dec + Jan (boundary rollovers are 0)
    const sumReal =
      Number(spreadsheet.getCellValue('budget202611', 'real-saved')) +
      Number(spreadsheet.getCellValue('budget202612', 'real-saved')) +
      Number(spreadsheet.getCellValue('budget202701', 'real-saved'));
    const sumAdjusted =
      Number(spreadsheet.getCellValue('budget202611', 'adjusted-saved')) +
      Number(spreadsheet.getCellValue('budget202612', 'adjusted-saved')) +
      Number(spreadsheet.getCellValue('budget202701', 'adjusted-saved'));
    expect(sumAdjusted).toBe(sumReal);
  });

  it('excludes hidden categories and income categories from rollover totals', async () => {
    spreadsheet.set('budget202612!budget-salary', 100000);
    spreadsheet.set('budget202612!sum-amount-salary', 50000);
    spreadsheet.set('budget202612!carryover-salary', true);
    spreadsheet.set('budget202612!budget-hidden-cat', 40000);
    spreadsheet.set('budget202612!carryover-hidden-cat', true);
    await flush();

    expect(spreadsheet.getCellValue('budget202612', 'total-rollover-out')).toBe(
      0,
    );
    expect(spreadsheet.getCellValue('budget202701', 'total-rollover-in')).toBe(
      0,
    );
    expect(
      spreadsheet.getCellValue('budget202701', 'carryover-in-salary'),
    ).toBe(0);
  });

  it('exposes positive and negative carryover-in values from previous month permanent rollover', async () => {
    spreadsheet.set('budget202611!budget-card', 200000);
    spreadsheet.set('budget202611!carryover-card', true);
    spreadsheet.set('budget202611!budget-shopping', 10000);
    spreadsheet.set('budget202611!sum-amount-shopping', -22000);
    spreadsheet.set('budget202611!carryover-shopping', true);
    await flush();

    // Positive permanent rollover carried into December
    expect(spreadsheet.getCellValue('budget202612', 'carryover-in-card')).toBe(
      200000,
    );
    // Negative permanent rollover carried into December
    expect(
      spreadsheet.getCellValue('budget202612', 'carryover-in-shopping'),
    ).toBe(-12000);
    // Turning permanent rollover off in November clears December carryover-in
    spreadsheet.set('budget202611!carryover-shopping', false);
    await flush();
    expect(
      spreadsheet.getCellValue('budget202612', 'carryover-in-shopping'),
    ).toBe(0);
  });
});

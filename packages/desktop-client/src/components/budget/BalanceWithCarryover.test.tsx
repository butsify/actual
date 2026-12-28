import { theme } from '@actual-app/components/theme';
import { setNumberFormat } from '@actual-app/core/shared/util';
import type { CategoryEntity } from '@actual-app/core/types/models';
import { render, screen, within } from '@testing-library/react';

import { BalanceCell } from '#components/mobile/budget/BalanceCell';
import { MobileSheetBalanceHeader } from '#components/mobile/MobileSheetBalanceHeader';
import { SheetNameProvider } from '#hooks/useSheetName';
import {
  configureTestAppStore,
  createTestQueryClient,
  TestProviders,
} from '#mocks';
import { mergeSyncedPrefs } from '#prefs/prefsSlice';
import { envelopeBudget, trackingBudget } from '#spreadsheet/bindings';

import { BalanceWithCarryover } from './BalanceWithCarryover';
import { IncomeCategoryMonth } from './envelope/EnvelopeBudgetComponents';

vi.mock(
  '@actual-app/core/platform/client/connection',
  () => import('#mocks/connection'),
);
vi.mock('@actual-app/components/hooks/useResponsive', () => ({
  useResponsive: () => ({ isNarrowWidth: false }),
}));

let sheetValues: Record<string, number | boolean | null> = {};

vi.mock('#hooks/useSheetValue', () => ({
  useSheetValue: (binding: string | { name: string }) => {
    const name = typeof binding === 'string' ? binding : binding.name;
    return sheetValues[name] ?? null;
  },
}));

const category: CategoryEntity = {
  id: 'groceries',
  name: 'Groceries',
  group: 'usual',
  is_income: false,
};

const incomeCategory: CategoryEntity = {
  id: 'salary',
  name: 'Salary',
  group: 'income',
  is_income: true,
};

function setSheetValues({
  goal = 65000,
  budget = 40000,
  leftover = 40000,
  longGoal = null,
}: {
  goal?: number | null;
  budget?: number;
  leftover?: number;
  longGoal?: number | null;
} = {}) {
  sheetValues = {
    'goal-groceries': goal,
    'budget-groceries': budget,
    'leftover-groceries': leftover,
    'long-goal-groceries': longGoal,
  };
}

function setIncomeSheetValues({
  goal = 500000,
  budget = 0,
  received = 120000,
  longGoal = null,
}: {
  goal?: number | null;
  budget?: number;
  received?: number;
  longGoal?: number | null;
} = {}) {
  sheetValues = {
    'goal-salary': goal,
    'budget-salary': budget,
    'sum-amount-salary': received,
    'long-goal-salary': longGoal,
  };
}

function renderBalance({
  isMobile = false,
  isSheetHeader = false,
  isGoalTemplatesEnabled = true,
  isIncome = false,
  hideFraction = false,
  budgetType = 'envelope',
  categoryOverride,
}: {
  isMobile?: boolean;
  isSheetHeader?: boolean;
  isGoalTemplatesEnabled?: boolean;
  isIncome?: boolean;
  hideFraction?: boolean;
  budgetType?: 'envelope' | 'tracking';
  categoryOverride?: CategoryEntity;
} = {}) {
  const client = createTestQueryClient();
  const store = configureTestAppStore({ queryClient: client });
  if (isGoalTemplatesEnabled) {
    store.dispatch(mergeSyncedPrefs({ 'flags.goalTemplatesEnabled': 'true' }));
  }
  store.dispatch(mergeSyncedPrefs({ budgetType }));
  if (hideFraction) {
    setNumberFormat({ format: 'comma-dot', hideFraction: true });
    store.dispatch(mergeSyncedPrefs({ hideFraction: 'true' }));
  }
  const shownCategory =
    categoryOverride ?? (isIncome ? incomeCategory : category);
  const budget = budgetType === 'tracking' ? trackingBudget : envelopeBudget;
  // Income categories show what was received rather than what is left
  const balance = isIncome
    ? budget.catSumAmount(shownCategory.id)
    : budget.catBalance(shownCategory.id);
  const bindings = {
    carryover: budget.catCarryover(shownCategory.id),
    ...(budgetType === 'tracking' && !isIncome
      ? {
          overspendRollover: trackingBudget.catOverspendRollover(
            shownCategory.id,
          ),
          overspendAccepted: trackingBudget.catOverspendAccepted(
            shownCategory.id,
          ),
        }
      : {}),
    balance,
    goal: budget.catGoal(shownCategory.id),
    budgeted: budget.catBudgeted(shownCategory.id),
    longGoal: budget.catLongGoal(shownCategory.id),
    isIncome,
    category: shownCategory,
  };
  const { container } = render(
    <TestProviders queryClient={client} store={store}>
      <SheetNameProvider name="budget202401">
        {isSheetHeader ? (
          <MobileSheetBalanceHeader label="Balance" {...bindings} />
        ) : isMobile ? (
          <BalanceCell
            binding={balance}
            category={shownCategory}
            aria-label={
              isIncome && budgetType === 'tracking'
                ? `Show transactions for ${shownCategory.name} category`
                : `Open balance menu for ${shownCategory.name} category`
            }
          />
        ) : (
          <BalanceWithCarryover
            {...bindings}
            shouldInlineGoalStatus={hideFraction}
          />
        )}
      </SheetNameProvider>
    </TestProviders>,
  );
  return container;
}

afterEach(() => {
  setNumberFormat({ format: 'comma-dot', hideFraction: false });
});

describe('BalanceWithCarryover goal progress ring', () => {
  const longTermCategory: CategoryEntity = {
    ...category,
    goal_def: JSON.stringify([
      { type: 'goal', directive: 'goal', amount: 1140 },
    ]),
  };

  it.each([false, true])(
    'shows the tracking long-term goal without a monthly goal (mobile=%s)',
    isMobile => {
      setSheetValues({ goal: null, budget: 0, leftover: 60724 });
      renderBalance({
        isMobile,
        budgetType: 'tracking',
        categoryOverride: longTermCategory,
      });
      expect(
        screen.getByRole('img', { name: 'Underfunded, 53% of goal' }),
      ).toBeInTheDocument();
    },
  );

  it('uses the saved long-term goal instead of an overwritten monthly goal', () => {
    setSheetValues({
      goal: 10000,
      longGoal: 0,
      budget: 0,
      leftover: 60724,
    });
    renderBalance({
      budgetType: 'tracking',
      isSheetHeader: true,
      categoryOverride: longTermCategory,
    });
    expect(screen.getByText('1,140.00')).toBeInTheDocument();
    expect(screen.getByText('Underfunded (-532.76)')).toBeInTheDocument();
    expect(screen.getByText('Goal')).toBeInTheDocument();
  });

  it('keeps envelope goal values unchanged', () => {
    setSheetValues({ goal: 65000, budget: 40000, leftover: 40000 });
    renderBalance({
      budgetType: 'envelope',
      categoryOverride: longTermCategory,
    });
    expect(
      screen.getByRole('img', { name: 'Underfunded, 61% of goal' }),
    ).toBeInTheDocument();
  });

  it('keeps monthly tracking goals based on the budgeted amount', () => {
    setSheetValues({ goal: 269439, budget: 134720, leftover: 60724 });
    renderBalance({
      budgetType: 'tracking',
      categoryOverride: {
        ...category,
        goal_def: JSON.stringify([
          { type: 'fixed', directive: 'template', amount: 2694.39 },
        ]),
      },
    });
    expect(
      screen.getByRole('img', { name: 'Underfunded, 50% of goal' }),
    ).toBeInTheDocument();
  });

  it('hides the tracking long-term goal when goal templates are disabled', () => {
    setSheetValues({ goal: null, budget: 0, leftover: 60724 });
    renderBalance({
      budgetType: 'tracking',
      isGoalTemplatesEnabled: false,
      categoryOverride: longTermCategory,
    });
    expect(screen.queryByRole('img')).toBeNull();
    expect(screen.getByTestId('budget202401!leftover-groceries')).toHaveStyle({
      color: theme.budgetNumberPositive,
    });
  });

  it('shows the stop-arrow indicator in orange for one-month overspending rollover in tracking budgets', () => {
    sheetValues = {
      'budget-groceries': 30000,
      'leftover-groceries': -42143,
      'overspend-rollover-groceries': true,
    };
    const container = renderBalance({ budgetType: 'tracking' });
    expect(
      container.querySelector(
        '[title="Overspending rolls over to next month only"]',
      ),
    ).toBeInTheDocument();
    expect(screen.getByTestId('budget202401!leftover-groceries')).toHaveStyle({
      color: theme.warningText,
    });
  });

  it('colors permanent rollover overspending orange in tracking budgets', () => {
    sheetValues = {
      'budget-groceries': 30000,
      'leftover-groceries': -42143,
      'carryover-groceries': true,
    };
    renderBalance({ budgetType: 'tracking' });
    expect(screen.getByTestId('budget202401!leftover-groceries')).toHaveStyle({
      color: theme.warningText,
    });
  });

  it('colors accepted overspending orange and shows a checkmark until spending goes deeper', () => {
    sheetValues = {
      'budget-groceries': 30000,
      'leftover-groceries': -42143,
      'overspend-accepted-groceries': -42143,
    };
    const first = renderBalance({ budgetType: 'tracking' });
    expect(
      first.querySelector('[title="Overspending accepted"]'),
    ).toBeInTheDocument();
    expect(screen.getByTestId('budget202401!leftover-groceries')).toHaveStyle({
      color: theme.warningText,
    });

    sheetValues = {
      'budget-groceries': 30000,
      'leftover-groceries': -45000,
      'overspend-accepted-groceries': -42143,
    };
    const second = renderBalance({ budgetType: 'tracking' });
    expect(
      second.querySelector('[title="Overspending accepted"]'),
    ).not.toBeInTheDocument();
    expect(
      within(second).getByTestId('budget202401!leftover-groceries'),
    ).toHaveStyle({
      color: theme.budgetNumberNegative,
    });
  });

  it.each([
    ['61', {}],
    ['0', { budget: 0 }],
    // Long goals compare the balance, not the budgeted amount
    ['61', { longGoal: 1, budget: 90000 }],
    ['99', { longGoal: 1, budget: 0, leftover: 64999 }],
  ] as const)(
    'draws the ring at %s%% beside the yellow balance when underfunded',
    (progress, values) => {
      setSheetValues(values);
      renderBalance();
      const ring = screen.getByRole('img', {
        name: `Underfunded, ${progress}% of goal`,
      });
      expect(ring.querySelector('title')).toHaveTextContent(
        `Underfunded, ${progress}% of goal`,
      );
      const amount = screen.getByTestId('budget202401!leftover-groceries');
      expect(amount).toHaveTextContent(/^[\d,.]+$/);
      expect(amount).toHaveStyle({ color: theme.templateNumberUnderFunded });
    },
  );

  it.each([
    ['funded', { budget: 65000, leftover: 65000 }, true],
    ['overfunded', { budget: 90000, leftover: 90000 }, true],
    [
      'funded by its balance',
      { longGoal: 1, budget: 0, leftover: 70000 },
      true,
    ],
    ['overspent', { budget: 65000, leftover: -2500 }, true],
    ['without a goal', { goal: null }, true],
    ['with the feature flag off', {}, false],
  ])('draws no ring when %s', (_, values, isGoalTemplatesEnabled) => {
    setSheetValues(values);
    const container = renderBalance({ isGoalTemplatesEnabled });
    expect(screen.queryByRole('img')).toBeNull();
    expect(container.querySelector('svg')).toBeNull();
    expect(
      screen.getByTestId('budget202401!leftover-groceries'),
    ).toHaveTextContent(/^-?[\d,.]+$/);
  });

  it.each([
    ['funded', { budget: 65000, leftover: 65000 }],
    ['funded by its balance', { longGoal: 1, budget: 0, leftover: 70000 }],
  ])('turns the balance green when %s', (_, values) => {
    setSheetValues(values);
    renderBalance();
    expect(screen.getByTestId('budget202401!leftover-groceries')).toHaveStyle({
      color: theme.templateNumberFunded,
    });
  });

  it.each([
    ['without a goal', { goal: null, budget: 65000, leftover: 65000 }, true],
    ['with the feature flag off', { budget: 65000, leftover: 65000 }, false],
  ])(
    'keeps the usual balance colour when %s',
    (_, values, isGoalTemplatesEnabled) => {
      setSheetValues(values);
      renderBalance({ isGoalTemplatesEnabled });
      expect(screen.getByTestId('budget202401!leftover-groceries')).toHaveStyle(
        { color: theme.budgetNumberPositive },
      );
    },
  );

  it('reads as the amount followed by its status', () => {
    setSheetValues();
    renderBalance();
    const ring = screen.getByRole('img', { name: 'Underfunded, 61% of goal' });
    const amount = screen.getByTestId('budget202401!leftover-groceries');
    expect(
      amount.compareDocumentPosition(ring) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
  });

  it('agrees with the goal status when decimals are hidden', () => {
    setSheetValues({ goal: 10040, longGoal: 1, budget: 0, leftover: 10000 });
    renderBalance({ hideFraction: true });
    expect(screen.queryByRole('img')).toBeNull();
    expect(
      screen.getByRole('progressbar', { name: 'Goal progress' }),
    ).toHaveAttribute('aria-valuenow', '100');
  });
});

describe('BalanceCell goal progress ring', () => {
  it('adds the ring and the status to the button label', () => {
    setSheetValues();
    renderBalance({ isMobile: true });
    const button = screen.getByRole('button', {
      name: 'Open balance menu for Groceries category, Underfunded, 61% of goal',
    });
    expect(button.querySelector('svg')).not.toBeNull();
    expect(button).toHaveTextContent('400.00');
    expect(within(button).getByText('400.00')).toHaveStyle({
      color: theme.templateNumberUnderFunded,
    });
  });

  it.each([
    ['without a goal', { goal: null }, theme.budgetNumberPositive],
    [
      'once funded',
      { budget: 65000, leftover: 65000 },
      theme.templateNumberFunded,
    ],
  ])('draws no ring %s', (_, values, color) => {
    setSheetValues(values);
    renderBalance({ isMobile: true });
    const button = screen.getByRole('button', {
      name: 'Open balance menu for Groceries category',
    });
    expect(button.querySelector('svg')).toBeNull();
    expect(within(button).getByText(/^[\d,.]+$/)).toHaveStyle({ color });
  });
});

describe('MobileSheetBalanceHeader goal colour', () => {
  it('turns the balance green once the goal is funded', () => {
    setSheetValues({ budget: 65000, leftover: 65000 });
    renderBalance({ isSheetHeader: true });
    expect(screen.getByText('Fully funded')).toBeInTheDocument();
    expect(screen.getByTestId('budget202401!leftover-groceries')).toHaveStyle({
      color: theme.templateNumberFunded,
    });
  });
});

describe('Goals on income categories', () => {
  // Envelope budgets don't apply templates to income, so a goal found there was
  // left by a tracking budget
  it.each([
    ['budget table', {}],
    ['mobile budget', { isMobile: true }],
    ['balance menu', { isSheetHeader: true }],
  ])('ignores the goal of an envelope income category in the %s', (_, view) => {
    setIncomeSheetValues();
    renderBalance({ ...view, isIncome: true });
    expect(screen.queryByRole('img')).toBeNull();
    expect(screen.queryByRole('progressbar')).toBeNull();
    expect(screen.getByText('1,200.00')).toHaveStyle({
      color: theme.budgetNumberPositive,
    });
  });

  it('ignores the goal of an envelope income category in its received cell', () => {
    setIncomeSheetValues();
    const client = createTestQueryClient();
    const store = configureTestAppStore({ queryClient: client });
    store.dispatch(mergeSyncedPrefs({ 'flags.goalTemplatesEnabled': 'true' }));
    render(
      <TestProviders queryClient={client} store={store}>
        <SheetNameProvider name="budget202401">
          <IncomeCategoryMonth
            category={incomeCategory}
            month="2024-01"
            editing={false}
            onEdit={vi.fn()}
            onShowActivity={vi.fn()}
            onBudgetAction={vi.fn()}
          />
        </SheetNameProvider>
      </TestProviders>,
    );
    expect(screen.queryByRole('img')).toBeNull();
    expect(screen.getByText('1,200.00')).toHaveStyle({
      color: theme.budgetNumberPositive,
    });
  });

  it.each([
    // The income budgeted for the month counts towards the goal
    ['60%', { budget: 300000 }],
    // A long goal counts the income received
    ['24%', { budget: 500000, longGoal: 1 }],
  ] as const)(
    'draws the ring at %s on a tracking income category',
    (progress, values) => {
      setIncomeSheetValues(values);
      renderBalance({ isMobile: true, isIncome: true, budgetType: 'tracking' });
      const button = screen.getByRole('button', {
        name: `Show transactions for Salary category, Underfunded, ${progress} of goal`,
      });
      expect(within(button).getByText('1,200.00')).toHaveStyle({
        color: theme.templateNumberUnderFunded,
      });
    },
  );

  it('turns a tracking income category green once its goal is budgeted', () => {
    setIncomeSheetValues({ budget: 500000 });
    renderBalance({ isMobile: true, isIncome: true, budgetType: 'tracking' });
    expect(screen.queryByRole('img')).toBeNull();
    expect(screen.getByText('1,200.00')).toHaveStyle({
      color: theme.templateNumberFunded,
    });
  });
});

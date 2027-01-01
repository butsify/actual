import { useState } from 'react';
import { MemoryRouter } from 'react-router';

import {
  budgetTransfersPrefKey,
  serializeTrackingBudgetTransfers,
} from '@actual-app/core/shared/tracking-transfers';
import { setNumberFormat } from '@actual-app/core/shared/util';
import type { CategoryEntity } from '@actual-app/core/types/models';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import { SheetNameProvider } from '#hooks/useSheetName';
import {
  configureTestAppStore,
  createTestQueryClient,
  TestProviders,
} from '#mocks';
import { mergeSyncedPrefs } from '#prefs/prefsSlice';

import { CategoryMonth } from './TrackingBudgetComponents';

vi.mock(
  '@actual-app/core/platform/client/connection',
  () => import('#mocks/connection'),
);

vi.mock('#components/NotesButton', () => ({
  NotesButton: () => null,
}));

vi.mock('#hooks/useCategoryScheduleGoalTemplateIndicator', () => ({
  useCategoryScheduleGoalTemplateIndicator: () => ({
    schedule: null,
    scheduleStatus: null,
    isScheduleRecurring: false,
    description: '',
  }),
}));

vi.mock('#hooks/useCategories', () => ({
  useCategoriesById: () => ({
    data: {
      list: {
        food: { id: 'food', name: 'Food', group: 'exp', is_income: false },
        clothing: {
          id: 'clothing',
          name: 'Clothing',
          group: 'exp',
          is_income: false,
        },
      },
    },
  }),
}));

let sheetValues: Record<string, number | boolean | null> = {};

const mockSpreadsheet = {
  bind: (
    sheetName: string,
    binding: string | { name: string },
    callback: (result: {
      name: string;
      value: number | boolean | null;
    }) => void,
  ) => {
    const name = typeof binding === 'string' ? binding : binding.name;
    // Mirror Actual's real Spreadsheet.bind, which invokes the callback
    // synchronously on every bind (including when a binding changes).
    callback({
      name: `${sheetName}!${name}`,
      value: sheetValues[name] ?? null,
    });
    return () => undefined;
  },
};

vi.mock('#hooks/useSpreadsheet', () => ({
  useSpreadsheet: () => mockSpreadsheet,
}));

const foodCategory: CategoryEntity = {
  id: 'food',
  name: 'Food',
  group: 'exp',
  is_income: false,
};

function Harness({
  onBudgetAction,
}: {
  onBudgetAction: (month: string, action: string, args: unknown) => void;
}) {
  const [editing, setEditing] = useState(false);

  return (
    <CategoryMonth
      month="2026-12"
      category={foodCategory}
      editing={editing}
      onEdit={catId => setEditing(catId === foodCategory.id)}
      onBudgetAction={onBudgetAction}
      onShowActivity={vi.fn()}
    />
  );
}

function renderHarness(
  onBudgetAction: (month: string, action: string, args: unknown) => void,
  syncedPrefs: Record<string, string> = {},
) {
  const queryClient = createTestQueryClient();
  const store = configureTestAppStore({ queryClient });
  store.dispatch(mergeSyncedPrefs({ budgetType: 'tracking', ...syncedPrefs }));
  return render(
    <MemoryRouter>
      <TestProviders store={store} queryClient={queryClient}>
        <SheetNameProvider name="budget202612">
          <Harness onBudgetAction={onBudgetAction} />
        </SheetNameProvider>
      </TestProviders>
    </MemoryRouter>,
  );
}

describe('tracking CategoryMonth budget cell editing', () => {
  beforeEach(() => {
    setNumberFormat({ format: 'comma-dot', hideFraction: false });
    sheetValues = {
      'budget-food': 30000,
      'effective-budget-food': 30000,
      'overspend-rollover-cover-food': 0,
      'budget-transfer-food': 0,
      'sum-amount-food': -12000,
      'leftover-food': 18000,
    };
  });

  it('keeps the budget input open when clicked and saves updated budget amounts', async () => {
    const onBudgetAction = vi.fn();
    renderHarness(onBudgetAction);

    await userEvent.click(screen.getByText('300.00'));
    const input = await screen.findByRole('textbox');
    expect(input).toHaveValue('300.00');

    await userEvent.clear(input);
    await userEvent.type(input, '450.00{Enter}');

    expect(onBudgetAction).toHaveBeenCalledWith('2026-12', 'budget-amount', {
      category: 'food',
      amount: 45000,
    });
  });

  it('displays effective budget with transfer badge while editing the base budget without closing', async () => {
    sheetValues = {
      'budget-food': 0,
      'overspend-rollover-cover-food': 2000,
      'budget-transfer-food': 5000,
      'effective-budget-food': 5000,
      'sum-amount-food': 0,
      'leftover-food': 3000,
    };
    const transferKey = budgetTransfersPrefKey('2026-12');
    const onBudgetAction = vi.fn();
    renderHarness(onBudgetAction, {
      [transferKey]: serializeTrackingBudgetTransfers([
        {
          id: 'tr-1',
          from: 'clothing',
          to: 'food',
          amount: 5000,
          createdAt: 1,
        },
      ]),
    });

    // Shows effective budget (0 + 50 = 50.00; overspending cover 20.00 reduces leftover, not budget) and badges
    expect(screen.getByText('50.00')).toBeInTheDocument();
    expect(screen.getByText('→| −20.00')).toBeInTheDocument();
    expect(screen.getByText('⇄ +50.00')).toBeInTheDocument();

    // Clicking edits the stored base budget (0.00) and stays open
    await userEvent.click(screen.getByText('50.00'));
    const input = await screen.findByRole('textbox');
    expect(input).toHaveValue('0.00');

    await userEvent.clear(input);
    await userEvent.type(input, '125.00{Enter}');

    expect(onBudgetAction).toHaveBeenCalledWith('2026-12', 'budget-amount', {
      category: 'food',
      amount: 12500,
    });
  });

  it('shows both positive and negative carryover-in badges from previous month', async () => {
    sheetValues = {
      'budget-food': 0,
      'overspend-rollover-cover-food': 0,
      'budget-transfer-food': 0,
      'carryover-in-food': 200000,
      'effective-budget-food': 0,
      'sum-amount-food': 0,
      'leftover-food': 200000,
    };
    const { unmount } = renderHarness(vi.fn());

    expect(screen.getByText('→ +2,000.00')).toBeInTheDocument();
    expect(screen.getByTestId('budget')).toHaveAttribute(
      'title',
      'Base: 0.00\n→ +2,000.00 carried over from last month',
    );

    unmount();

    // Negative permanent rollover from last month
    sheetValues = {
      ...sheetValues,
      'carryover-in-food': -12000,
      'leftover-food': -12000,
    };
    renderHarness(vi.fn());

    expect(screen.getByText('→ −120.00')).toBeInTheDocument();
    expect(screen.getByTestId('budget')).toHaveAttribute(
      'title',
      'Base: 0.00\n→ −120.00 carried over from last month',
    );
  });
});

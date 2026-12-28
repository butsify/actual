import type { ComponentProps } from 'react';

import { send } from '@actual-app/core/platform/client/connection';
import {
  budgetTransfersPrefKey,
  serializeTrackingBudgetTransfers,
} from '@actual-app/core/shared/tracking-transfers';
import { setNumberFormat } from '@actual-app/core/shared/util';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import {
  configureTestAppStore,
  createTestQueryClient,
  TestProviders,
} from '#mocks';
import { mergeSyncedPrefs } from '#prefs/prefsSlice';

import { TrackingBudgetTransferModal } from './TrackingBudgetTransferModal';

vi.mock('@actual-app/core/platform/client/connection', () => ({
  send: vi.fn(),
  listen: vi.fn(() => vi.fn()),
}));

vi.mock('#hooks/useCategories', () => ({
  useCategories: () => ({
    data: {
      grouped: [
        {
          id: 'exp',
          name: 'Expenses',
          is_income: false,
          hidden: false,
          categories: [
            {
              id: 'clothing',
              name: 'Clothing',
              group: 'exp',
              is_income: false,
            },
            { id: 'food', name: 'Food', group: 'exp', is_income: false },
            { id: 'fun', name: 'Fun', group: 'exp', is_income: false },
          ],
        },
        {
          id: 'inc',
          name: 'Income',
          is_income: true,
          hidden: false,
          categories: [
            { id: 'salary', name: 'Salary', group: 'inc', is_income: true },
          ],
        },
      ],
      list: [
        { id: 'clothing', name: 'Clothing', group: 'exp', is_income: false },
        { id: 'food', name: 'Food', group: 'exp', is_income: false },
        { id: 'fun', name: 'Fun', group: 'exp', is_income: false },
        { id: 'salary', name: 'Salary', group: 'inc', is_income: true },
      ],
    },
  }),
}));

function renderModal(
  props: ComponentProps<typeof TrackingBudgetTransferModal>,
  syncedPrefs: Record<string, string> = {},
) {
  const queryClient = createTestQueryClient();
  const store = configureTestAppStore({ queryClient });
  store.dispatch(mergeSyncedPrefs(syncedPrefs));
  return render(
    <TestProviders store={store} queryClient={queryClient}>
      <TrackingBudgetTransferModal {...props} />
    </TestProviders>,
  );
}

describe('TrackingBudgetTransferModal', () => {
  beforeEach(() => {
    setNumberFormat({ format: 'comma-dot', hideFraction: false });
    vi.mocked(send).mockResolvedValue([
      { name: 'budget202612!leftover-clothing', value: 12000 },
      { name: 'budget202612!leftover-food', value: -5000 },
      { name: 'budget202612!leftover-fun', value: 3000 },
    ]);
  });

  afterEach(() => {
    vi.clearAllMocks();
  });

  it('enforces max cap and submits add-tracking-transfer in transfer-out mode', async () => {
    const onBudgetAction = vi.fn();
    renderModal({
      month: '2026-12',
      mode: 'transfer-out',
      categoryId: 'clothing',
      onBudgetAction,
    });

    await waitFor(() => {
      expect(screen.getByText('Max: 120.00')).toBeInTheDocument();
    });

    await userEvent.click(screen.getByText('Food'));
    const input = screen.getAllByRole('textbox')[0];
    await userEvent.clear(input);
    await userEvent.type(input, '20000');
    await userEvent.tab();

    expect(await screen.findByRole('alert')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Transfer' })).toBeDisabled();

    await userEvent.click(screen.getByText('Max: 120.00'));
    await userEvent.click(screen.getByRole('button', { name: 'Transfer' }));

    expect(onBudgetAction).toHaveBeenCalledWith(
      '2026-12',
      'add-tracking-transfer',
      {
        from: 'clothing',
        to: 'food',
        amount: 12000,
      },
    );
  });

  it('lists only categories with positive balance in cover-from mode and caps default amount', async () => {
    const onBudgetAction = vi.fn();
    renderModal({
      month: '2026-12',
      mode: 'cover-from',
      categoryId: 'food',
      onBudgetAction,
    });

    await waitFor(() => {
      expect(screen.getByText('Clothing')).toBeInTheDocument();
    });
    expect(screen.getByText('Fun')).toBeInTheDocument();
    expect(screen.queryByText('Salary')).not.toBeInTheDocument();

    // Selecting Fun (balance 30.00) caps Food's overspending (50.00) down to 30.00
    await userEvent.click(screen.getByText('Fun'));
    await userEvent.click(screen.getByRole('button', { name: 'Transfer' }));

    expect(onBudgetAction).toHaveBeenCalledWith(
      '2026-12',
      'add-tracking-transfer',
      {
        from: 'fun',
        to: 'food',
        amount: 3000,
      },
    );
  });

  it('lists existing transfers and removes one in manage mode', async () => {
    const onBudgetAction = vi.fn();
    const key = budgetTransfersPrefKey('2026-12');
    renderModal(
      {
        month: '2026-12',
        mode: 'manage',
        onBudgetAction,
      },
      {
        [key]: serializeTrackingBudgetTransfers([
          {
            id: 'tr-1',
            from: 'clothing',
            to: 'food',
            amount: 5000,
            createdAt: 1,
          },
        ]),
      },
    );

    expect(screen.getByText('Clothing → Food')).toBeInTheDocument();
    await userEvent.click(
      screen.getByRole('button', {
        name: 'Remove transfer of 50.00 from Clothing to Food',
      }),
    );

    expect(onBudgetAction).toHaveBeenCalledWith(
      '2026-12',
      'remove-tracking-transfer',
      { id: 'tr-1' },
    );
  });
});

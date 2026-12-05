import type { ComponentProps } from 'react';

import { generateAccount } from '@actual-app/core/mocks';
import { act, render, screen } from '@testing-library/react';

vi.mock(
  '@actual-app/core/platform/client/connection',
  () => import('#mocks/connection'),
);

vi.mock('../../languages', () => ({
  languages: {
    '/locale/en.json': vi.fn().mockResolvedValue({}),
    '/locale/de.json': vi.fn().mockResolvedValue({}),
  },
}));

async function setup(selection?: string) {
  vi.resetModules();
  const { initServer, clearServer } =
    await import('@actual-app/core/platform/client/connection');
  const { configureTestAppStore, createTestQueryClient, TestProviders } =
    await import('#mocks');
  const { SpreadsheetProvider } = await import('#hooks/useSpreadsheet');
  const { mergeSyncedPrefs } = await import('#prefs/prefsSlice');
  const { BudgetAccountBalance } = await import('./BudgetAccountBalance');
  const values: Record<string, number> = {
    'balance-a': 10000,
    'balance-b': -3000,
    'balance-off': 2500,
    'balance-closed': 90000,
  };
  const queriedCells: string[] = [];

  initServer({
    'accounts-get': async () => [
      { ...generateAccount('Account A'), id: 'a' },
      { ...generateAccount('Account B'), id: 'b' },
      { ...generateAccount('Off budget', false, true), id: 'off' },
      { ...generateAccount('Closed'), id: 'closed', closed: 1 },
    ],
    'create-query': async () => 'ok',
    'get-cell': async ({
      sheetName,
      name,
    }: {
      sheetName: string;
      name: string;
    }) => {
      queriedCells.push(name);
      return { name: `${sheetName}!${name}`, value: values[name] };
    },
  });

  const queryClient = createTestQueryClient();
  const store = configureTestAppStore({ queryClient });
  store.dispatch(
    mergeSyncedPrefs({
      numberFormat: 'comma-dot',
      ...(selection === undefined
        ? {}
        : { 'budget-account-balance-accounts': selection }),
    }),
  );

  function renderBalance(
    props: ComponentProps<typeof BudgetAccountBalance> = {},
  ) {
    return render(
      <TestProviders queryClient={queryClient} store={store}>
        <SpreadsheetProvider>
          <BudgetAccountBalance {...props} />
        </SpreadsheetProvider>
      </TestProviders>,
    );
  }

  return { clearServer, queriedCells, renderBalance };
}

describe('BudgetAccountBalance', () => {
  it('updates the visible balance labels when the language changes', async () => {
    const { clearServer, renderBalance } = await setup('[]');
    const { default: i18n } = await import('i18next');
    renderBalance();

    expect(await screen.findByText('No accounts selected')).toBeInTheDocument();

    await act(async () => {
      await i18n.changeLanguage('de');
    });

    expect(screen.getByText('Aktueller Kontostand')).toBeInTheDocument();
    expect(screen.getByText('Keine Konten ausgewählt')).toBeInTheDocument();
    await act(async () => {
      await i18n.changeLanguage('en');
    });
    expect(screen.getByText('Current account balance')).toBeInTheDocument();
    await clearServer();
  }, 30000);

  it('defaults to active on-budget accounts and includes negative balances', async () => {
    const { clearServer, queriedCells, renderBalance } = await setup();
    renderBalance({ month: '2026-12', currentMonth: '2026-12' });

    expect(await screen.findByText('70.00')).toBeInTheDocument();
    expect(queriedCells.sort()).toEqual(['balance-a', 'balance-b']);
    await clearServer();
  });

  it('uses the selected accounts and ignores closed, missing, and duplicate ids', async () => {
    const { clearServer, queriedCells, renderBalance } = await setup(
      '["a","a","off","closed","missing"]',
    );
    renderBalance();

    expect(await screen.findByText('125.00')).toBeInTheDocument();
    expect(queriedCells.sort()).toEqual(['balance-a', 'balance-off']);
    await clearServer();
  });

  it('does not present a current balance as a historical desktop balance', async () => {
    const { clearServer, queriedCells, renderBalance } = await setup();
    renderBalance({ month: '2026-11', currentMonth: '2026-12' });

    expect(
      screen.queryByRole('group', { name: 'Current account balance' }),
    ).not.toBeInTheDocument();
    expect(queriedCells).toEqual([]);
    await clearServer();
  });

  it('labels the balance as current and handles an empty selection', async () => {
    const { clearServer, queriedCells, renderBalance } = await setup('[]');
    renderBalance();

    expect(
      await screen.findByRole('group', { name: 'Current account balance' }),
    ).toBeInTheDocument();
    expect(screen.getByText('No accounts selected')).toBeInTheDocument();
    expect(queriedCells).toEqual([]);
    await clearServer();
  });
});

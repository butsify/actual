import { generateAccount } from '@actual-app/core/mocks';
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react';

vi.mock(
  '@actual-app/core/platform/client/connection',
  () => import('#mocks/connection'),
);

vi.mock('../../languages', () => ({
  languages: {
    '/locale/en.json': vi.fn().mockResolvedValue({}),
    '/locale/de.json': vi.fn().mockResolvedValue({
      'On budget': 'Innerhalb des Budgets',
    }),
  },
}));

async function setup() {
  vi.resetModules();
  const { initServer, clearServer } =
    await import('@actual-app/core/platform/client/connection');
  const { configureTestAppStore, createTestQueryClient, TestProviders } =
    await import('#mocks');
  const { mergeLocalPrefs, mergeSyncedPrefs } =
    await import('#prefs/prefsSlice');
  const { BudgetAccountBalanceSettings } =
    await import('./BudgetAccountBalanceSettings');

  const writes: {
    value: string;
    resolve: () => void;
    reject: (error: Error) => void;
  }[] = [];
  initServer({
    'accounts-get': async () => [
      { ...generateAccount('Account A'), id: 'a' },
      { ...generateAccount('Account B'), id: 'b' },
    ],
    'preferences/save': ({ value }: { value: string | undefined }) => {
      if (value === undefined) {
        throw new Error('Expected a selection to save');
      }
      return new Promise<void>((resolve, reject) => {
        writes.push({ value, resolve, reject });
      });
    },
  });

  const queryClient = createTestQueryClient();
  const store = configureTestAppStore({ queryClient });
  store.dispatch(mergeLocalPrefs({ id: 'budget-1' }));
  store.dispatch(
    mergeSyncedPrefs({ 'budget-account-balance-accounts': '["a"]' }),
  );
  const view = render(
    <TestProviders queryClient={queryClient} store={store}>
      <BudgetAccountBalanceSettings />
    </TestProviders>,
  );

  return { clearServer, store, view, writes };
}

describe('BudgetAccountBalanceSettings', () => {
  it('updates all account selection labels when the language changes', async () => {
    const { clearServer } = await setup();
    const { default: i18n } = await import('i18next');

    expect(
      await screen.findByText('Budget account balance'),
    ).toBeInTheDocument();

    await act(async () => {
      await i18n.changeLanguage('de');
    });

    expect(screen.getByText('Kontostand im Budget')).toBeInTheDocument();
    expect(
      screen.getByText(
        'Wähle die Konten, deren Kontostände in der Budgetübersicht zusammengezählt werden.',
      ),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: 'Alle auswählen' }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: 'Auswahl aufheben' }),
    ).toBeInTheDocument();
    await act(async () => {
      await i18n.changeLanguage('en');
    });
    expect(
      screen.getByRole('button', { name: 'Select all' }),
    ).toBeInTheDocument();
    await clearServer();
  }, 30000);

  it('keeps rapid changes and saves them in the order selected', async () => {
    const { clearServer, store, writes } = await setup();
    const accountA = await screen.findByLabelText('Account A');
    const accountB = screen.getByLabelText('Account B');

    fireEvent.click(accountA);
    fireEvent.click(accountB);
    expect(accountA).not.toBeChecked();
    expect(accountB).toBeChecked();

    await waitFor(() => expect(writes).toHaveLength(1));
    expect(JSON.parse(writes[0].value)).toEqual([]);
    await act(async () => writes[0].resolve());
    await waitFor(() => expect(writes).toHaveLength(2));
    expect(JSON.parse(writes[1].value)).toEqual(['b']);
    expect(accountA).not.toBeChecked();
    expect(accountB).toBeChecked();

    await act(async () => writes[1].resolve());
    await waitFor(() =>
      expect(
        store.getState().prefs.synced['budget-account-balance-accounts'],
      ).toBe('["b"]'),
    );
    await clearServer();
  }, 30000);

  it('reports a failed save and still processes a later selection', async () => {
    const consoleError = vi
      .spyOn(console, 'error')
      .mockImplementation(() => undefined);
    const { clearServer, store, writes } = await setup();
    const accountA = await screen.findByLabelText('Account A');
    const accountB = screen.getByLabelText('Account B');

    fireEvent.click(accountA);
    fireEvent.click(accountB);
    await waitFor(() => expect(writes).toHaveLength(1));
    await act(async () => writes[0].reject(new Error('Selection save failed')));
    await waitFor(() => expect(writes).toHaveLength(2));
    expect(JSON.parse(writes[1].value)).toEqual(['b']);
    await act(async () => writes[1].resolve());

    await waitFor(() =>
      expect(
        store.getState().prefs.synced['budget-account-balance-accounts'],
      ).toBe('["b"]'),
    );
    expect(store.getState().notifications.notifications).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          type: 'error',
          message: 'Selection save failed',
        }),
      ]),
    );
    consoleError.mockRestore();
    await clearServer();
  });

  it('restores the saved selection if the last save fails', async () => {
    const consoleError = vi
      .spyOn(console, 'error')
      .mockImplementation(() => undefined);
    const { clearServer, store, writes } = await setup();
    const accountA = await screen.findByLabelText('Account A');

    fireEvent.click(accountA);
    expect(accountA).not.toBeChecked();
    await waitFor(() => expect(writes).toHaveLength(1));
    await act(async () => writes[0].reject(new Error('Selection save failed')));

    await waitFor(() => expect(accountA).toBeChecked());
    expect(
      store.getState().prefs.synced['budget-account-balance-accounts'],
    ).toBe('["a"]');
    expect(store.getState().notifications.notifications).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          type: 'error',
          message: 'Selection save failed',
        }),
      ]),
    );
    consoleError.mockRestore();
    await clearServer();
  });

  it('does not apply queued changes to a different budget', async () => {
    const consoleError = vi
      .spyOn(console, 'error')
      .mockImplementation(() => undefined);
    const { clearServer, store, writes } = await setup();
    const { resetApp } = await import('#app/appSlice');
    const { mergeLocalPrefs, mergeSyncedPrefs } =
      await import('#prefs/prefsSlice');
    fireEvent.click(await screen.findByLabelText('Account A'));
    fireEvent.click(screen.getByLabelText('Account B'));
    await waitFor(() => expect(writes).toHaveLength(1));

    act(() => {
      store.dispatch(resetApp());
      store.dispatch(mergeLocalPrefs({ id: 'budget-2' }));
      store.dispatch(
        mergeSyncedPrefs({ 'budget-account-balance-accounts': '["other"]' }),
      );
    });
    await act(async () => writes[0].resolve());
    await waitFor(() =>
      expect(store.getState().notifications.notifications).toEqual(
        expect.arrayContaining([expect.objectContaining({ type: 'error' })]),
      ),
    );
    expect(writes).toHaveLength(1);
    expect(
      store.getState().prefs.synced['budget-account-balance-accounts'],
    ).toBe('["other"]');
    consoleError.mockRestore();
    await clearServer();
  });
});

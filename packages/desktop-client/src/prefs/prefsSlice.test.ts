import type { GlobalPrefs } from '@actual-app/core/types/prefs';

vi.mock(
  '@actual-app/core/platform/client/connection',
  () => import('#mocks/connection'),
);

async function setup() {
  vi.resetModules();
  const { initServer } =
    await import('@actual-app/core/platform/client/connection');
  const { configureTestAppStore, createTestQueryClient } =
    await import('#mocks');
  const { loadGlobalPrefs, loadPrefs, saveGlobalPrefs } =
    await import('./prefsSlice');

  let storedGlobalPrefs: GlobalPrefs = {};
  let globalLoads = 0;
  let releaseFirstLoad: (() => void) | undefined;

  initServer({
    'load-prefs': async () => ({}),
    'preferences/get': async () => ({}),
    'save-global-prefs': async prefs => {
      storedGlobalPrefs = { ...storedGlobalPrefs, ...prefs };
      return 'ok';
    },
    'load-global-prefs': async () => {
      const snapshot = storedGlobalPrefs;
      globalLoads++;
      if (globalLoads === 1) {
        await new Promise<void>(resolve => {
          releaseFirstLoad = resolve;
        });
      }
      return snapshot;
    },
  });

  return {
    store: configureTestAppStore({ queryClient: createTestQueryClient() }),
    loadGlobalPrefs,
    loadPrefs,
    saveGlobalPrefs,
    waitForFirstLoad: () => vi.waitFor(() => expect(globalLoads).toBe(1)),
    releaseFirstLoad: () => releaseFirstLoad?.(),
  };
}

describe('prefsSlice', () => {
  it('keeps a global pref saved while loadGlobalPrefs is in flight', async () => {
    const { store, loadGlobalPrefs, saveGlobalPrefs, ...server } =
      await setup();

    const loading = store.dispatch(loadGlobalPrefs());
    await server.waitForFirstLoad();
    await store.dispatch(saveGlobalPrefs({ prefs: { theme: 'light' } }));
    server.releaseFirstLoad();
    await loading;

    expect(store.getState().prefs.global.theme).toBe('light');
  });

  it('keeps a global pref saved while loadPrefs is in flight', async () => {
    const { store, loadPrefs, saveGlobalPrefs, ...server } = await setup();

    const loading = store.dispatch(loadPrefs());
    await server.waitForFirstLoad();
    await store.dispatch(saveGlobalPrefs({ prefs: { theme: 'light' } }));
    server.releaseFirstLoad();
    await loading;

    expect(store.getState().prefs.global.theme).toBe('light');
  });

  it('keeps a synced pref saved while loadPrefs is in flight', async () => {
    vi.resetModules();
    const { initServer, clearServer } =
      await import('@actual-app/core/platform/client/connection');
    const { configureTestAppStore, createTestQueryClient } =
      await import('#mocks');
    const { loadPrefs, saveSyncedPrefs } = await import('./prefsSlice');
    let storedSelection = '["a"]';
    let reads = 0;
    let releaseFirstRead: (() => void) | undefined;

    initServer({
      'load-prefs': async () => ({ id: 'budget-1' }),
      'load-global-prefs': async () => ({}),
      'preferences/get': async () => {
        const snapshot = storedSelection;
        reads++;
        if (reads === 1) {
          await new Promise<void>(resolve => {
            releaseFirstRead = resolve;
          });
        }
        return { 'budget-account-balance-accounts': snapshot };
      },
      'preferences/save': async ({ value }: { value: string | undefined }) => {
        if (value === undefined) {
          throw new Error('Expected a selection to save');
        }
        storedSelection = value;
      },
    });

    const store = configureTestAppStore({
      queryClient: createTestQueryClient(),
    });
    const loading = store.dispatch(loadPrefs());
    await vi.waitFor(() => expect(reads).toBe(1));
    await store.dispatch(
      saveSyncedPrefs({
        prefs: { 'budget-account-balance-accounts': '["b"]' },
      }),
    );
    releaseFirstRead?.();
    await loading;

    expect(reads).toBe(2);
    expect(
      store.getState().prefs.synced['budget-account-balance-accounts'],
    ).toBe('["b"]');
    await clearServer();
  });

  it('refreshes a synced selection when another device updates preferences', async () => {
    vi.resetModules();
    const { initServer, serverPush, clearServer } =
      await import('@actual-app/core/platform/client/connection');
    const { configureTestAppStore, createTestQueryClient } =
      await import('#mocks');
    const { mergeLocalPrefs, mergeSyncedPrefs } = await import('./prefsSlice');
    const { listenForSyncEvent } = await import('../sync-events');
    initServer({
      'load-prefs': async () => ({ id: 'budget-1' }),
      'load-global-prefs': async () => ({}),
      'preferences/get': async () => ({
        'budget-account-balance-accounts': '["b"]',
      }),
    });
    const queryClient = createTestQueryClient();
    const store = configureTestAppStore({ queryClient });
    store.dispatch(mergeLocalPrefs({ id: 'budget-1' }));
    store.dispatch(
      mergeSyncedPrefs({ 'budget-account-balance-accounts': '["a"]' }),
    );
    const unlisten = listenForSyncEvent(store, queryClient);

    serverPush('sync-event', { type: 'applied', tables: ['preferences'] });
    await vi.waitFor(() =>
      expect(
        store.getState().prefs.synced['budget-account-balance-accounts'],
      ).toBe('["b"]'),
    );
    unlisten();
    await clearServer();
  });

  it.each([
    { state: 'closed', nextId: undefined },
    { state: 'switched', nextId: 'budget-2' },
  ])(
    'does not restore the old budget when it is $state during a refresh',
    async ({ nextId }) => {
      vi.resetModules();
      const { initServer, clearServer } =
        await import('@actual-app/core/platform/client/connection');
      const { configureTestAppStore, createTestQueryClient } =
        await import('#mocks');
      const { resetApp } = await import('#app/appSlice');
      const { loadPrefs, mergeLocalPrefs } = await import('./prefsSlice');
      let releaseRead: (() => void) | undefined;

      initServer({
        'load-prefs': async () => ({ id: 'budget-1' }),
        'load-global-prefs': async () => ({}),
        'preferences/get': async () => {
          await new Promise<void>(resolve => {
            releaseRead = resolve;
          });
          return { 'budget-account-balance-accounts': '["a"]' };
        },
      });
      const store = configureTestAppStore({
        queryClient: createTestQueryClient(),
      });
      store.dispatch(mergeLocalPrefs({ id: 'budget-1' }));
      const loading = store.dispatch(
        loadPrefs({ expectedBudgetId: 'budget-1' }),
      );
      await vi.waitFor(() => expect(releaseRead).toBeDefined());
      store.dispatch(resetApp());
      if (nextId) {
        store.dispatch(mergeLocalPrefs({ id: nextId }));
      }
      releaseRead?.();
      await loading;

      expect(store.getState().prefs.local.id).toBe(nextId);
      expect(
        store.getState().prefs.synced['budget-account-balance-accounts'],
      ).toBeUndefined();
      await clearServer();
    },
  );
});

import type { CategoryEntity } from '@actual-app/core/types/models';
import { act, renderHook } from '@testing-library/react';

import {
  configureTestAppStore,
  createTestQueryClient,
  TestProviders,
} from '#mocks';
import { mergeSyncedPrefs } from '#prefs/prefsSlice';

import { useOverspentCategories } from './useOverspentCategories';

const listeners = new Map<string, (result: { value: unknown }) => void>();
const values = new Map<string, unknown>();

const mockSpreadsheet = {
  bind: (
    sheetName: string,
    binding: string | { name: string },
    callback: (result: { value: unknown }) => void,
  ) => {
    const field = typeof binding === 'string' ? binding : binding.name;
    const key = `${sheetName}!${field}`;
    listeners.set(key, callback);
    callback({ value: values.get(key) ?? null });
    return () => {
      listeners.delete(key);
    };
  },
};

const categories: CategoryEntity[] = [
  { id: 'cat-a', name: 'Food', group: 'grp-1', is_income: false },
];

vi.mock('./useSpreadsheet', () => ({
  useSpreadsheet: () => mockSpreadsheet,
}));

vi.mock('./useCategories', () => ({
  useCategories: () => ({
    data: {
      list: categories,
      grouped: [{ id: 'grp-1', name: 'Living', categories }],
    },
  }),
}));

function setCell(key: string, value: unknown) {
  values.set(key, value);
  listeners.get(key)?.({ value });
}

describe('useOverspentCategories (tracking)', () => {
  beforeEach(() => {
    listeners.clear();
    values.clear();
  });

  function renderOverspent() {
    const queryClient = createTestQueryClient();
    const store = configureTestAppStore({ queryClient });
    store.dispatch(mergeSyncedPrefs({ budgetType: 'tracking' }));
    return renderHook(() => useOverspentCategories({ month: '2026-12' }), {
      wrapper: ({ children }) => (
        <TestProviders queryClient={queryClient} store={store}>
          {children}
        </TestProviders>
      ),
    });
  }

  it('hides categories with one-month overspending rollover', () => {
    values.set('budget202612!leftover-cat-a', -42143);
    const { result } = renderOverspent();
    expect(result.current.categories.map(c => c.id)).toEqual(['cat-a']);

    act(() => setCell('budget202612!overspend-rollover-cat-a', true));
    expect(result.current.categories).toEqual([]);
  });

  it('hides accepted overspending until balance drops lower than the threshold', () => {
    values.set('budget202612!leftover-cat-a', -42143);
    const { result } = renderOverspent();
    expect(result.current.categories.map(c => c.id)).toEqual(['cat-a']);

    act(() => setCell('budget202612!overspend-accepted-cat-a', -42143));
    expect(result.current.categories).toEqual([]);

    // Deeper spend re-triggers the warning
    act(() => setCell('budget202612!leftover-cat-a', -45000));
    expect(result.current.categories.map(c => c.id)).toEqual(['cat-a']);
    expect(result.current.totalAmount).toBe(-45000);
  });
});

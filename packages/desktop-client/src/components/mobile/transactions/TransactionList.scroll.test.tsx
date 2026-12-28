import { useRef } from 'react';
import type { ReactNode } from 'react';
import { MemoryRouter } from 'react-router';

import type { TransactionEntity } from '@actual-app/core/types/models';
import { fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { DisplayPayeeProvider } from '#hooks/useDisplayPayee';
import { ScrollProvider } from '#hooks/useScrollListener';
import { SelectedProvider, useSelected } from '#hooks/useSelected';
import { TestProviders } from '#mocks';

import {
  _clearSavedScrollPositionsForTest,
  TransactionList,
} from './TransactionList';

vi.mock(
  '@actual-app/core/platform/client/connection',
  () => import('#mocks/connection'),
);
vi.mock('./TransactionListItem', () => ({
  ROW_HEIGHT: 60,
  TransactionListItem: ({
    transaction,
  }: {
    transaction: TransactionEntity;
  }) => <div>{transaction.id}</div>,
}));

const mockTransactions: TransactionEntity[] = Array.from(
  { length: 20 },
  (_, i) => ({
    id: `tx-${i}`,
    account: 'acc-1',
    date: '2026-12-01',
    amount: -1000,
  }),
);

function Wrapper({ children }: { children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const selected = useSelected('transactions', mockTransactions, []);
  return (
    <TestProviders>
      <MemoryRouter initialEntries={['/accounts/acc-1']}>
        <DisplayPayeeProvider transactions={mockTransactions}>
          <SelectedProvider instance={selected}>
            <div ref={ref}>
              <ScrollProvider scrollableRef={ref}>{children}</ScrollProvider>
            </div>
          </SelectedProvider>
        </DisplayPayeeProvider>
      </MemoryRouter>
    </TestProviders>
  );
}

describe('TransactionList scroll restoration', () => {
  beforeEach(() => {
    _clearSavedScrollPositionsForTest();
    vi.spyOn(window, 'requestAnimationFrame').mockImplementation(cb => {
      cb(0);
      return 1;
    });
    vi.spyOn(window, 'cancelAnimationFrame').mockImplementation(
      () => undefined,
    );
  });

  it('saves and restores scrollTop across unmount and remount for the same route', () => {
    const first = render(
      <Wrapper>
        <TransactionList
          isLoading={false}
          transactions={mockTransactions}
          isLoadingMore={false}
          onLoadMore={vi.fn()}
        />
      </Wrapper>,
    );

    const listBox = screen.getByRole('listbox', { name: 'Transaction list' });
    Object.defineProperty(listBox, 'scrollHeight', {
      configurable: true,
      value: 2000,
    });
    Object.defineProperty(listBox, 'clientHeight', {
      configurable: true,
      value: 500,
    });
    Object.defineProperty(listBox, 'scrollTop', {
      configurable: true,
      writable: true,
      value: 420,
    });
    fireEvent.scroll(listBox);
    first.unmount();

    const second = render(
      <Wrapper>
        <TransactionList
          isLoading
          transactions={mockTransactions}
          isLoadingMore={false}
          onLoadMore={vi.fn()}
        />
      </Wrapper>,
    );

    const remounted = second.container.querySelector(
      '[role="listbox"]',
    ) as HTMLElement;
    expect(remounted).not.toBeNull();
    Object.defineProperty(remounted, 'scrollHeight', {
      configurable: true,
      value: 2000,
    });
    Object.defineProperty(remounted, 'clientHeight', {
      configurable: true,
      value: 500,
    });
    let restoredValue = 0;
    Object.defineProperty(remounted, 'scrollTop', {
      configurable: true,
      get: () => restoredValue,
      set: (value: number) => {
        restoredValue = value;
      },
    });

    second.rerender(
      <Wrapper>
        <TransactionList
          isLoading={false}
          transactions={mockTransactions}
          isLoadingMore={false}
          onLoadMore={vi.fn()}
        />
      </Wrapper>,
    );

    expect(restoredValue).toBe(420);
  });
});

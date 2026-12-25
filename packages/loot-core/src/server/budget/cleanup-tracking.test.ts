import { vi } from 'vitest';

import * as db from '#server/db';
import type { CleanupTemplate } from '#types/models/cleanup-templates';

import * as actions from './actions';
import { cleanupTemplate } from './cleanup-template';

vi.mock('./actions', () => ({
  getSheetValue: vi.fn(),
  isTrackingBudget: vi.fn(() => true),
  setBudget: vi.fn(),
  setGoal: vi.fn(),
}));

vi.mock('#server/db', () => ({
  all: vi.fn(),
  first: vi.fn(),
}));

vi.mock('./cleanup-template-notes', () => ({
  storeNoteCleanups: vi.fn(),
}));

const MONTH = '2026-08';

type TestCategory = {
  id: string;
  cleanup_def?: CleanupTemplate[];
  is_income?: 1 | 0;
};

function setup({
  categories,
  sheetValues,
  carryover = [],
  overspendRollover = [],
  overspendAccepted = {},
}: {
  categories: TestCategory[];
  sheetValues: Record<string, number>;
  carryover?: string[];
  overspendRollover?: string[];
  overspendAccepted?: Record<string, number>;
}) {
  vi.mocked(db.all).mockImplementation(async (sql: string) => {
    if (sql.includes('cleanup_groups')) return [];
    return categories.map(c => ({
      id: c.id,
      name: c.id,
      is_income: c.is_income ?? 0,
      cleanup_def: c.cleanup_def ? JSON.stringify(c.cleanup_def) : null,
    }));
  });
  vi.mocked(db.first).mockImplementation(
    async (sql: string, params?: unknown[]) => {
      if (sql.includes('preferences')) {
        const key = String(params?.[0] ?? '');
        const rolloverCategory = overspendRollover.find(
          id => key === `tracking-overspend-rollover-${MONTH}-${id}`,
        );
        if (rolloverCategory) {
          return { value: '1' };
        }
        for (const [id, amount] of Object.entries(overspendAccepted)) {
          if (key === `tracking-overspend-accepted-${MONTH}-${id}`) {
            return { value: String(amount) };
          }
        }
        return null;
      }
      expect(sql).toContain('reflect_budgets');
      return carryover.includes(params?.[1] as string)
        ? { carryover: 1 }
        : null;
    },
  );
  vi.mocked(actions.getSheetValue).mockImplementation(
    async (_sheet: string, key: string) => sheetValues[key] ?? 0,
  );
}

function finalBudget(categoryId: string) {
  const calls = vi
    .mocked(actions.setBudget)
    .mock.calls.map(([args]) => args)
    .filter(args => args.category === categoryId);
  return calls.at(-1)?.amount;
}

const source: CleanupTemplate = { role: 'source', groupId: null };
const sink = (weight: number): CleanupTemplate => ({
  role: 'sink',
  groupId: null,
  weight,
});

describe('cleanupTemplate - tracking budget', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  test('moves source leftovers to overspent categories, then to sinks', async () => {
    setup({
      categories: [
        { id: 'food', cleanup_def: [source] },
        { id: 'fun' },
        { id: 'savings', cleanup_def: [sink(1)] },
      ],
      sheetValues: {
        'budget-food': 50000,
        'leftover-food': 20000,
        'budget-fun': 10000,
        'leftover-fun': -5000,
        'budget-savings': 0,
      },
    });

    const result = await cleanupTemplate({ month: MONTH });

    expect(finalBudget('food')).toBe(30000);
    expect(finalBudget('fun')).toBe(15000);
    expect(finalBudget('savings')).toBe(15000);
    expect(actions.setGoal).not.toHaveBeenCalled();
    expect(result).toMatchObject({
      message: 'cleanup-applied',
      sourceCount: 1,
    });
  });

  test('splits the pool by weight without losing cents', async () => {
    setup({
      categories: [
        { id: 'src', cleanup_def: [source] },
        { id: 'a', cleanup_def: [sink(1)] },
        { id: 'b', cleanup_def: [sink(2)] },
      ],
      sheetValues: { 'budget-src': 1000, 'leftover-src': 1000 },
    });

    await cleanupTemplate({ month: MONTH });

    expect(finalBudget('a')).toBe(333);
    expect(finalBudget('b')).toBe(667);
  });

  test('does not cover categories that roll overspending over', async () => {
    setup({
      categories: [{ id: 'src', cleanup_def: [source] }, { id: 'rollover' }],
      sheetValues: {
        'budget-src': 1000,
        'leftover-src': 1000,
        'leftover-rollover': -500,
      },
      carryover: ['rollover'],
    });

    await cleanupTemplate({ month: MONTH });

    expect(finalBudget('rollover')).toBeUndefined();
  });

  test('does not cover categories with one-month overspending rollover', async () => {
    setup({
      categories: [
        { id: 'src', cleanup_def: [source] },
        { id: 'once' },
        { id: 'sink', cleanup_def: [sink(1)] },
      ],
      sheetValues: {
        'budget-src': 1000,
        'leftover-src': 1000,
        'budget-once': 300,
        'leftover-once': -500,
        'budget-sink': 0,
      },
      overspendRollover: ['once'],
    });

    await cleanupTemplate({ month: MONTH });

    expect(finalBudget('once')).toBeUndefined();
    expect(finalBudget('sink')).toBe(1000);
  });

  test('still covers categories with accepted overspending', async () => {
    setup({
      categories: [
        { id: 'src', cleanup_def: [source] },
        { id: 'accepted' },
        { id: 'sink', cleanup_def: [sink(1)] },
      ],
      sheetValues: {
        'budget-src': 1000,
        'leftover-src': 1000,
        'budget-accepted': 300,
        'leftover-accepted': -500,
        'budget-sink': 0,
      },
      overspendAccepted: { accepted: -500 },
    });

    await cleanupTemplate({ month: MONTH });

    expect(finalBudget('accepted')).toBe(800);
    expect(finalBudget('sink')).toBe(500);
  });

  test('releases at most the current month budget of a rollover source', async () => {
    setup({
      categories: [
        { id: 'src', cleanup_def: [source] },
        { id: 'sink', cleanup_def: [sink(1)] },
      ],
      sheetValues: { 'budget-src': 1000, 'leftover-src': 5000 },
    });

    await cleanupTemplate({ month: MONTH });

    expect(finalBudget('src')).toBe(0);
    expect(finalBudget('sink')).toBe(1000);
  });

  test('skips overspent and income sources with a warning', async () => {
    setup({
      categories: [
        { id: 'over', cleanup_def: [source] },
        { id: 'salary', cleanup_def: [source], is_income: 1 },
      ],
      sheetValues: { 'budget-over': 1000, 'leftover-over': -1 },
    });

    const result = await cleanupTemplate({ month: MONTH });

    expect(actions.setBudget).not.toHaveBeenCalled();
    expect(result.message).toBe('cleanup-no-funds');
    expect(result.pre).toContain('over does not have available funds.');
    expect(result.pre).toContain('salary is an income category');
  });
});

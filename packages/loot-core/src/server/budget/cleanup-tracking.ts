// Fork extension: End-of-month cleanup for tracking budgets.
//
// Tracking budgets have no "To Budget" amount, so the envelope cleanup cannot
// move funds through it. Instead, freed budget from source categories goes
// into a local pool that first covers overspent categories and is then
// distributed to sink categories by weight. Total budgeted for the month never
// increases; anything left in the pool simply stays unbudgeted.
import * as db from '#server/db';
import * as monthUtils from '#shared/months';

import { getSheetValue, setBudget } from './actions';
import type {
  GroupOverspendRow,
  GroupSinkRow,
  GroupSourceRow,
} from './cleanup-template';
import { applyGroupCleanups, parseCleanupDef } from './cleanup-template';
import type { TemplateNotification } from './template-notification';
import {
  isOverspendRolloverValue,
  overspendRolloverPrefKey,
} from './tracking-overspend';

export async function processTrackingCleanup(
  month: string,
): Promise<TemplateNotification> {
  const sheetName = monthUtils.sheetForMonth(month);
  const dbMonth = parseInt(month.replace('-', ''));
  const warnings: string[] = [];

  const categories = await db.all<db.DbViewCategory>(
    'SELECT * FROM v_categories WHERE tombstone = 0',
  );

  const groupSource: GroupSourceRow[] = [];
  const groupSink: GroupSinkRow[] = [];
  const groupOverspend: GroupOverspendRow[] = [];
  const globalSources: db.DbViewCategory[] = [];
  const globalSinks: { cat: db.DbViewCategory; weight: number }[] = [];

  for (const category of categories) {
    const def = parseCleanupDef(category.cleanup_def);
    if (!def) continue;

    for (const row of def) {
      if (row.role === 'source') {
        if (row.groupId !== null) {
          groupSource.push({ category: category.id, groupId: row.groupId });
        } else {
          globalSources.push(category);
        }
      } else if (row.role === 'sink') {
        if (row.groupId !== null) {
          groupSink.push({
            category: category.id,
            groupId: row.groupId,
            weight: row.weight,
          });
        } else {
          globalSinks.push({ cat: category, weight: row.weight });
        }
      } else if (row.role === 'overspend') {
        groupOverspend.push({ category: category.id, groupId: row.groupId });
      }
    }
  }

  const groupRows = await db.all<{ id: string; name: string }>(
    'SELECT id, name FROM cleanup_groups WHERE tombstone = 0',
  );
  warnings.push(
    ...(await applyGroupCleanups(
      month,
      groupSource,
      groupSink,
      groupOverspend,
      new Map(groupRows.map(g => [g.id, g.name])),
      new Map(categories.map(c => [c.id, c.name])),
      'reflect_budgets',
    )),
  );

  let pool = 0;
  let numSources = 0;

  for (const category of globalSources) {
    if (category.is_income) {
      warnings.push(category.name + ' is an income category and was skipped.');
      continue;
    }
    const balance = await getSheetValue(sheetName, `leftover-${category.id}`);
    if (balance < 0) {
      warnings.push(category.name + ' does not have available funds.');
      continue;
    }
    const budgeted = await getSheetValue(sheetName, `budget-${category.id}`);
    // With rollover enabled, the leftover may include previous months'
    // carryover, but only this month's budget can be released.
    const released = Math.min(balance, Math.max(budgeted, 0));
    if (released === 0) continue;
    await setBudget({
      category: category.id,
      month,
      amount: budgeted - released,
    });
    pool += released;
    numSources += 1;
  }

  // Cover overspending first, unless the category rolls overspending over.
  for (const category of categories) {
    if (pool <= 0) break;
    if (category.is_income) continue;
    const balance = await getSheetValue(sheetName, `leftover-${category.id}`);
    if (balance >= 0) continue;

    const carryover = await db.first<Pick<db.DbReflectBudget, 'carryover'>>(
      'SELECT carryover FROM reflect_budgets WHERE month = ? and category = ?',
      [dbMonth, category.id],
    );
    if (carryover?.carryover) continue;

    const overspendRollover = await db.first<Pick<db.DbPreference, 'value'>>(
      'SELECT value FROM preferences WHERE id = ?',
      [overspendRolloverPrefKey(month, category.id)],
    );
    if (isOverspendRolloverValue(overspendRollover?.value)) continue;

    const budgeted = await getSheetValue(sheetName, `budget-${category.id}`);
    const cover = Math.min(Math.abs(balance), pool);
    await setBudget({
      category: category.id,
      month,
      amount: budgeted + cover,
    });
    pool -= cover;
  }

  const totalWeight = globalSinks.reduce((sum, s) => sum + s.weight, 0);
  if (pool > 0 && totalWeight > 0) {
    let remaining = pool;
    for (let i = 0; i < globalSinks.length; i++) {
      const { cat, weight } = globalSinks[i];
      const share =
        i === globalSinks.length - 1
          ? remaining
          : Math.min(remaining, Math.round((weight / totalWeight) * pool));
      if (share <= 0) continue;
      const budgeted = await getSheetValue(sheetName, `budget-${cat.id}`);
      await setBudget({ category: cat.id, month, amount: budgeted + share });
      remaining -= share;
    }
  }

  if (warnings.length) {
    return {
      type: 'warning',
      message: 'cleanup-no-funds',
      pre: warnings.join('\n\n'),
    };
  }
  if (numSources === 0) {
    return { type: 'message', message: 'cleanup-up-to-date' };
  }
  return {
    type: 'message',
    message: 'cleanup-applied',
    sourceCount: numSources,
    sinkCount: globalSinks.length,
  };
}

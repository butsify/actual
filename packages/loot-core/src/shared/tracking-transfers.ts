// Fork extension: preference keys, parsing, and delta calculation helpers for
// tracking budget transfers (Umschichtungen).
// Stored in Actual's existing CRDT `preferences` table to avoid DB schema changes.

export const BUDGET_TRANSFERS_PREFIX = 'tracking-budget-transfers-';

export type TrackingBudgetTransfer = {
  id: string;
  from: string;
  to: string;
  amount: number;
  createdAt: number;
};

export function budgetTransfersPrefKey(
  month: string,
): `tracking-budget-transfers-${string}` {
  return `${BUDGET_TRANSFERS_PREFIX}${month}`;
}

const MONTH_RE = /^\d{4}-\d{2}$/;

export function parseBudgetTransfersPrefId(
  id: string | null | undefined,
): string | null {
  if (!id || !id.startsWith(BUDGET_TRANSFERS_PREFIX)) {
    return null;
  }
  const month = id.slice(BUDGET_TRANSFERS_PREFIX.length);
  return MONTH_RE.test(month) ? month : null;
}

export function parseTrackingBudgetTransfers(
  raw: string | null | undefined,
): TrackingBudgetTransfer[] {
  if (typeof raw !== 'string' || raw.trim() === '') {
    return [];
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return [];
  }
  if (!Array.isArray(parsed)) {
    return [];
  }

  const result: TrackingBudgetTransfer[] = [];
  for (const item of parsed) {
    if (!item || typeof item !== 'object') {
      continue;
    }
    const candidate = item as Record<string, unknown>;
    const { id, from, to, amount, createdAt } = candidate;
    if (
      typeof id !== 'string' ||
      id.trim() === '' ||
      typeof from !== 'string' ||
      from.trim() === '' ||
      typeof to !== 'string' ||
      to.trim() === '' ||
      from === to ||
      typeof amount !== 'number' ||
      !Number.isInteger(amount) ||
      amount <= 0
    ) {
      continue;
    }
    result.push({
      id,
      from,
      to,
      amount,
      createdAt:
        typeof createdAt === 'number' && Number.isFinite(createdAt)
          ? createdAt
          : 0,
    });
  }
  return result;
}

export function serializeTrackingBudgetTransfers(
  transfers: TrackingBudgetTransfer[],
): string {
  return transfers.length === 0 ? '' : JSON.stringify(transfers);
}

export function computeTransferDeltas(
  transfers: TrackingBudgetTransfer[],
): Map<string, number> {
  const deltas = new Map<string, number>();
  for (const transfer of transfers) {
    deltas.set(
      transfer.from,
      (deltas.get(transfer.from) ?? 0) - transfer.amount,
    );
    deltas.set(transfer.to, (deltas.get(transfer.to) ?? 0) + transfer.amount);
  }
  for (const [catId, delta] of deltas) {
    if (delta === 0) {
      deltas.delete(catId);
    }
  }
  return deltas;
}

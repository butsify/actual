// Fork extension: preference keys and parsing helpers for tracking budget
// one-month overspending rollover (Option A) and accepted overspending (Option B2).
// Stored in Actual's existing CRDT `preferences` table to avoid DB schema changes.

export const OVERSPEND_ROLLOVER_PREFIX = 'tracking-overspend-rollover-';
export const OVERSPEND_ACCEPTED_PREFIX = 'tracking-overspend-accepted-';

export function overspendRolloverPrefKey(
  month: string,
  categoryId: string,
): `tracking-overspend-rollover-${string}-${string}` {
  return `${OVERSPEND_ROLLOVER_PREFIX}${month}-${categoryId}`;
}

export function overspendAcceptedPrefKey(
  month: string,
  categoryId: string,
): `tracking-overspend-accepted-${string}-${string}` {
  return `${OVERSPEND_ACCEPTED_PREFIX}${month}-${categoryId}`;
}

export type ParsedTrackingOverspendPref = {
  kind: 'rollover' | 'accepted';
  month: string;
  categoryId: string;
};

const MONTH_PREFIX_RE = /^(\d{4}-\d{2})-(.+)$/;

export function parseTrackingOverspendPrefId(
  id: string | null | undefined,
): ParsedTrackingOverspendPref | null {
  if (!id) {
    return null;
  }

  let kind: 'rollover' | 'accepted';
  let rest: string;

  if (id.startsWith(OVERSPEND_ROLLOVER_PREFIX)) {
    kind = 'rollover';
    rest = id.slice(OVERSPEND_ROLLOVER_PREFIX.length);
  } else if (id.startsWith(OVERSPEND_ACCEPTED_PREFIX)) {
    kind = 'accepted';
    rest = id.slice(OVERSPEND_ACCEPTED_PREFIX.length);
  } else {
    return null;
  }

  const match = MONTH_PREFIX_RE.exec(rest);
  if (!match) {
    return null;
  }

  const [, month, categoryId] = match;
  if (!categoryId) {
    return null;
  }

  return { kind, month, categoryId };
}

export function parseAcceptedAmount(
  value: string | number | null | undefined,
): number | null {
  if (typeof value === 'number') {
    return Number.isFinite(value) && value < 0 ? Math.trunc(value) : null;
  }
  if (typeof value !== 'string' || value.trim() === '') {
    return null;
  }
  const parsed = Number(value);
  return Number.isInteger(parsed) && parsed < 0 ? parsed : null;
}

export function isOverspendRolloverValue(
  value: string | boolean | number | null | undefined,
): boolean {
  return value === '1' || value === true;
}

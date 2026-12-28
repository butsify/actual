import { describe, expect, it } from 'vitest';

import {
  formatExpenseNotification,
  getDueScheduleSlot,
  parseScheduleTimes,
} from './scheduler';

describe('server bank sync scheduler', () => {
  it('parses, deduplicates, and sorts schedule times with defaults', () => {
    expect(parseScheduleTimes('')).toEqual(['08:00', '18:00']);
    expect(parseScheduleTimes('18:00, 08:00, invalid, 08:00, 24:00')).toEqual([
      '08:00',
      '18:00',
    ]);
    expect(parseScheduleTimes('21:30,06:15')).toEqual(['06:15', '21:30']);
  });

  it('matches local Europe/Berlin slots across summer and winter time', () => {
    const times = ['08:00', '18:00'];
    // Winter (CET = UTC+1): 07:01 UTC -> 08:01 Europe/Berlin
    const winterDue = new Date('2026-01-15T07:01:00Z');
    expect(getDueScheduleSlot(winterDue, times, 'Europe/Berlin', null)).toBe(
      '2026-01-15 08:00',
    );
    expect(
      getDueScheduleSlot(winterDue, times, 'Europe/Berlin', '2026-01-15 08:00'),
    ).toBeNull();

    // Summer (CEST = UTC+2): 16:02 UTC -> 18:02 Europe/Berlin
    const summerDue = new Date('2026-07-15T16:02:00Z');
    expect(getDueScheduleSlot(summerDue, times, 'Europe/Berlin', null)).toBe(
      '2026-07-15 18:00',
    );

    // Outside catch-up window (18:10) -> null
    const tooLate = new Date('2026-07-15T16:10:00Z');
    expect(
      getDueScheduleSlot(tooLate, times, 'Europe/Berlin', null),
    ).toBeNull();
  });

  it('formats German expense notification messages (singular & plural)', () => {
    expect(formatExpenseNotification(1, 1290, 'EUR')).toMatch(
      /^Es gibt 1 neue Transaktion in Höhe von 12,90\s€$/,
    );
    expect(formatExpenseNotification(3, 8450, 'EUR')).toMatch(
      /^Es gibt 3 neue Transaktionen in Höhe von 84,50\s€$/,
    );
  });
});

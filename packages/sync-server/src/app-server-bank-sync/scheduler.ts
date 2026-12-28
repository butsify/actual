const DEFAULT_TIMES = ['08:00', '18:00'];
const TIME_RE = /^([01]\d|2[0-3]):([0-5]\d)$/;

export function parseScheduleTimes(raw: string | undefined | null): string[] {
  if (!raw || typeof raw !== 'string') {
    return [...DEFAULT_TIMES];
  }
  const seen = new Set<string>();
  for (const part of raw.split(',')) {
    const trimmed = part.trim();
    if (TIME_RE.test(trimmed)) {
      seen.add(trimmed);
    }
  }
  if (seen.size === 0) {
    return [...DEFAULT_TIMES];
  }
  return Array.from(seen).sort();
}

export function getLocalDateAndTime(
  now: Date,
  timeZone: string,
): { date: string; time: string } {
  const formatter = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  });
  const parts = formatter.formatToParts(now);
  const get = (type: string) => parts.find(p => p.type === type)?.value ?? '00';
  const hour = get('hour') === '24' ? '00' : get('hour');
  return {
    date: `${get('year')}-${get('month')}-${get('day')}`,
    time: `${hour}:${get('minute')}`,
  };
}

function minutesOfDay(hhmm: string): number {
  const [h, m] = hhmm.split(':').map(Number);
  return h * 60 + m;
}

export function getDueScheduleSlot(
  now: Date,
  times: string[],
  timeZone: string,
  lastExecutedSlot: string | null,
  catchUpWindowMinutes = 5,
): string | null {
  const { date, time } = getLocalDateAndTime(now, timeZone);
  const currentMinutes = minutesOfDay(time);

  for (const slotTime of times) {
    const slotMinutes = minutesOfDay(slotTime);
    const diff = currentMinutes - slotMinutes;
    if (diff >= 0 && diff <= catchUpWindowMinutes) {
      const slotKey = `${date} ${slotTime}`;
      if (lastExecutedSlot !== slotKey) {
        return slotKey;
      }
    }
  }

  return null;
}

export function formatExpenseNotification(
  count: number,
  totalCents: number,
  currencyCode = 'EUR',
): string {
  const absAmount = Math.abs(totalCents) / 100;
  let formatted: string;
  try {
    formatted = new Intl.NumberFormat('de-DE', {
      style: 'currency',
      currency: currencyCode || 'EUR',
    }).format(absAmount);
  } catch {
    formatted = `${absAmount.toFixed(2).replace('.', ',')} ${currencyCode || 'EUR'}`;
  }

  if (count === 1) {
    return `Es gibt 1 neue Transaktion in Höhe von ${formatted}`;
  }
  return `Es gibt ${count} neue Transaktionen in Höhe von ${formatted}`;
}

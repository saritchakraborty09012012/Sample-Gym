import { SITE } from './site';

function istParts(date = new Date()) {
  const fmt = new Intl.DateTimeFormat('en-GB', {
    timeZone: SITE.timezone,
    weekday: 'short',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
  const parts = fmt.formatToParts(date);
  const get = (t: string) => parts.find((p) => p.type === t)?.value || '';
  const weekdayMap: Record<string, number> = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 };
  return {
    day: weekdayMap[get('weekday')] ?? 0,
    minutes: parseInt(get('hour'), 10) * 60 + parseInt(get('minute'), 10),
    label: `${get('hour')}:${get('minute')}`,
  };
}

function toMinutes(hhmm: string) {
  const [h, m] = hhmm.split(':').map(Number);
  return h * 60 + m;
}

export function getOpenStatus(date = new Date()) {
  const { day, minutes } = istParts(date);
  const today = SITE.hours[day];
  if (!today) {
    return { open: false, label: 'Closed today (Sunday)', detail: 'Opens Monday at 6:00 AM IST' };
  }
  const openM = toMinutes(today.open);
  const closeM = toMinutes(today.close);
  if (minutes < openM) {
    return { open: false, label: 'Closed now', detail: `Opens today at 6:00 AM IST` };
  }
  if (minutes >= closeM) {
    const next = SITE.hours[(day + 1) % 7];
    return { open: false, label: 'Closed now', detail: next ? 'Opens tomorrow at 6:00 AM IST' : 'Opens Monday at 6:00 AM IST' };
  }
  return { open: true, label: 'Open now', detail: 'Closes today at 9:30 PM IST' };
}

export function isValidIndianPhone(value: string) {
  return /^(\+?91)?[6-9]\d{9}$/.test(value.replace(/[\s-]/g, ''));
}

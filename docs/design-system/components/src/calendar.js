/* Dates for Calendar. Days are 'YYYY-MM-DD' strings in local time: no clock and no time zone to go wrong. */
export const keyOf = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
export const toDate = k => { const [y, m, d = 1] = k.split('-').map(Number); return new Date(y, m - 1, d); };
export const addDays = (k, n) => { const d = toDate(k); return keyOf(new Date(d.getFullYear(), d.getMonth(), d.getDate() + n)); };
// keeps the day where it can: a month after 31 January is 28 February
export const addMonths = (k, n) => { const d = toDate(k), last = new Date(d.getFullYear(), d.getMonth() + n + 1, 0); return keyOf(new Date(last.getFullYear(), last.getMonth(), Math.min(d.getDate(), last.getDate()))); };
/* The weeks that hold a month ('YYYY-MM'), whole, from weekStart (0 Sunday, 1 Monday) */
export function monthWeeks(month, weekStart = 1) {
  const first = toDate(month), lead = (first.getDay() - weekStart + 7) % 7, days = new Date(first.getFullYear(), first.getMonth() + 1, 0).getDate();
  return Array.from({ length: Math.ceil((lead + days) / 7) }, (_, w) => Array.from({ length: 7 }, (_, i) => addDays(month + '-01', w * 7 + i - lead)));
}
export const isWeekend = k => [0, 6].includes(toDate(k).getDay());

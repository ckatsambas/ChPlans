// Date helpers. Weeks start on Monday. Dates are stored as local "YYYY-MM-DD".

export const DAY_SHORT = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
export const DAY_LONG = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const MONTHS_LONG = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

const pad = (n) => String(n).padStart(2, '0');

export function iso(d) {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export function parse(s) {
  const [y, m, d] = s.split('-').map(Number);
  return new Date(y, m - 1, d);
}

export function today() {
  const d = new Date();
  return new Date(d.getFullYear(), d.getMonth(), d.getDate());
}

export function addDays(d, n) {
  const r = new Date(d);
  r.setDate(r.getDate() + n);
  return r;
}

export function addMonths(d, n) {
  return new Date(d.getFullYear(), d.getMonth() + n, 1);
}

/** Monday = 0 … Sunday = 6 */
export function dow(d) {
  return (d.getDay() + 6) % 7;
}

export function weekStart(d) {
  return addDays(new Date(d.getFullYear(), d.getMonth(), d.getDate()), -dow(d));
}

export function sameDay(a, b) {
  return iso(a) === iso(b);
}

export function diffDays(a, b) {
  return Math.round((parse(iso(b)) - parse(iso(a))) / 86400000);
}

export function fmtShort(d) {
  return `${DAY_SHORT[dow(d)]} ${d.getDate()} ${MONTHS[d.getMonth()]}`;
}

export function fmtLong(d) {
  return `${DAY_LONG[dow(d)]}, ${d.getDate()} ${MONTHS_LONG[d.getMonth()]}`;
}

export function fmtMonth(d) {
  return `${MONTHS_LONG[d.getMonth()]} ${d.getFullYear()}`;
}

export function fmtWeekRange(start) {
  const end = addDays(start, 6);
  if (start.getMonth() === end.getMonth()) {
    return `${start.getDate()}–${end.getDate()} ${MONTHS[end.getMonth()]}`;
  }
  return `${start.getDate()} ${MONTHS[start.getMonth()]} – ${end.getDate()} ${MONTHS[end.getMonth()]}`;
}

/** "Today", "Tomorrow", "Yesterday", "in 3 days", "2 days ago", else short date */
export function relative(dateStr) {
  const n = diffDays(today(), parse(dateStr));
  if (n === 0) return 'Today';
  if (n === 1) return 'Tomorrow';
  if (n === -1) return 'Yesterday';
  if (n > 1 && n < 7) return `in ${n} days`;
  if (n < -1 && n > -7) return `${-n} days ago`;
  return fmtShort(parse(dateStr));
}

export function minutes(hhmm) {
  const [h, m] = hhmm.split(':').map(Number);
  return h * 60 + m;
}

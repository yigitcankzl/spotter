export const pad = (n: number) => String(n).padStart(2, "0");

/** Local calendar date as YYYY-MM-DD. */
export function isoDate(d: Date) {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export function parseDate(iso: string) {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(y, m - 1, d);
}

export function addDays(d: Date, n: number) {
  const out = new Date(d.getFullYear(), d.getMonth(), d.getDate());
  out.setDate(out.getDate() + n);
  return out;
}

/** Monday of the week containing d (weeks start on Monday). */
export function mondayOf(d: Date) {
  const day = (d.getDay() + 6) % 7;
  return addDays(d, -day);
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

export function shortDate(iso: string) {
  const d = parseDate(iso);
  return `${MONTHS[d.getMonth()]} ${d.getDate()}`;
}

export function weekdayName(iso: string) {
  return DAYS[parseDate(iso).getDay()];
}

export function daysBetween(aIso: string, bIso: string) {
  return Math.round((parseDate(bIso).getTime() - parseDate(aIso).getTime()) / 86400000);
}

export function relativeDay(iso: string, todayIso: string) {
  const n = daysBetween(iso, todayIso);
  if (n === 0) return "Today";
  if (n === 1) return "Yesterday";
  if (n < 7) return `${weekdayName(iso)}`;
  return shortDate(iso);
}

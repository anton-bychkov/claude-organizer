const SEC = 1000, MIN = 60 * SEC, HOUR = 60 * MIN, DAY = 24 * HOUR, WEEK = 7 * DAY, MONTH = 30 * DAY, YEAR = 365 * DAY;

type Unit = "minute" | "hour" | "day" | "week" | "month" | "year";
const SHORT: Record<Unit, string> = { minute: "m", hour: "h", day: "d", week: "w", month: "mo", year: "y" };

/** Age split into a count and unit, or "now" under a minute. */
function relativeParts(mtimeMs: number, nowMs: number): { n: number; unit: Unit } | "now" {
  const d = Math.max(0, nowMs - mtimeMs);
  if (d < MIN) return "now";
  if (d < HOUR) return { n: Math.floor(d / MIN), unit: "minute" };
  if (d < DAY) return { n: Math.floor(d / HOUR), unit: "hour" };
  if (d < WEEK) return { n: Math.floor(d / DAY), unit: "day" };
  if (d < MONTH) return { n: Math.floor(d / WEEK), unit: "week" };
  if (d < YEAR) return { n: Math.floor(d / MONTH), unit: "month" };
  return { n: Math.floor(d / YEAR), unit: "year" };
}

/** Short human duration like "5m", "1d", "3w", "2mo", "1y". */
export function formatRelative(mtimeMs: number, nowMs: number): string {
  const p = relativeParts(mtimeMs, nowMs);
  return p === "now" ? "now" : `${p.n}${SHORT[p.unit]}`;
}

/** The same duration spelled out: "Just now", "5 minutes", "1 day", "3 weeks", "1 year". */
export function formatRelativeLong(mtimeMs: number, nowMs: number): string {
  const p = relativeParts(mtimeMs, nowMs);
  return p === "now" ? "Just now" : `${p.n} ${p.unit}${p.n === 1 ? "" : "s"}`;
}

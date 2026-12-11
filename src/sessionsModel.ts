import type { SessionMeta, SessionGroup } from "./types";
import { formatRelative, formatRelativeLong } from "./relativeTime";

export interface AgeBucket {
  key: string;          // short age, e.g. "1d" - unique within one group
  label: string;        // spelled-out age, e.g. "1 day"
  items: SessionMeta[]; // mtime desc
}

/**
 * Split a group's sessions by the age shown next to each row ("1d", "1w", ...),
 * newest bucket first. Each distinct age becomes one bucket.
 */
export function splitByAge(items: SessionMeta[], nowMs: number): AgeBucket[] {
  const buckets = new Map<string, AgeBucket>();
  for (const meta of [...items].sort((a, b) => b.mtimeMs - a.mtimeMs)) {
    const key = formatRelative(meta.mtimeMs, nowMs);
    let bucket = buckets.get(key);
    if (!bucket) {
      bucket = { key, label: formatRelativeLong(meta.mtimeMs, nowMs), items: [] };
      buckets.set(key, bucket);
    }
    bucket.items.push(meta);
  }
  return [...buckets.values()];
}

export type DateBucket = "today" | "yesterday" | "prev7" | "prev30" | "older";

const DAY_MS = 86_400_000;

/** Classify a file mtime into a date bucket relative to nowMs (local calendar day). */
export function bucketOf(mtimeMs: number, nowMs: number): DateBucket {
  const d = new Date(nowMs);
  const startOfToday = new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  if (mtimeMs >= startOfToday) return "today";
  if (mtimeMs >= startOfToday - DAY_MS) return "yesterday";
  if (mtimeMs >= startOfToday - 7 * DAY_MS) return "prev7";
  if (mtimeMs >= startOfToday - 30 * DAY_MS) return "prev30";
  return "older";
}

const DATE_GROUPS: { key: DateBucket; label: string }[] = [
  { key: "today", label: "Today" },
  { key: "yesterday", label: "Yesterday" },
  { key: "prev7", label: "Previous 7 Days" },
  { key: "prev30", label: "Previous 30 Days" },
  { key: "older", label: "Older" },
];

/**
 * Build an ordered list of groups. Archived sessions are removed from the normal
 * groups and collected into a trailing "Archived" group. Pinned sessions come first
 * (if any) and never appear elsewhere. If any non-pinned session has a custom group,
 * switch to group mode (custom groups alphabetically, then Ungrouped); otherwise use
 * date buckets. Explicitly created groups (`declaredGroups`) also switch to group mode
 * and are shown even when empty. Items within every group are mtime-descending.
 */
export function buildGroups(
  sessions: SessionMeta[],
  pinned: Set<string>,
  nowMs: number,
  groupOf: (sessionId: string) => string | undefined = () => undefined,
  archived: Set<string> = new Set<string>(),
  declaredGroups: readonly string[] = [],
): SessionGroup[] {
  const sorted = [...sessions].sort((a, b) => b.mtimeMs - a.mtimeMs);
  const live = sorted.filter((s) => !archived.has(s.sessionId));
  const groups: SessionGroup[] = [];

  const pinnedItems = live.filter((s) => pinned.has(s.sessionId));
  if (pinnedItems.length > 0) groups.push({ key: "pinned", label: "Pinned", items: pinnedItems });

  const rest = live.filter((s) => !pinned.has(s.sessionId));

  if (declaredGroups.length > 0 || rest.some((s) => groupOf(s.sessionId))) {
    const used = rest.map((s) => groupOf(s.sessionId)).filter((g): g is string => !!g);
    const declared = new Set(declaredGroups);
    const names = [...new Set([...used, ...declaredGroups])].sort();
    for (const name of names) {
      const items = rest.filter((s) => groupOf(s.sessionId) === name);
      if (items.length > 0 || declared.has(name)) groups.push({ key: `group:${name}`, label: name, items });
    }
    const ungrouped = rest.filter((s) => !groupOf(s.sessionId));
    if (ungrouped.length > 0) groups.push({ key: "ungrouped", label: "Ungrouped", items: ungrouped });
  } else {
    for (const { key, label } of DATE_GROUPS) {
      const items = rest.filter((s) => bucketOf(s.mtimeMs, nowMs) === key);
      if (items.length > 0) groups.push({ key, label, items });
    }
  }

  const archivedItems = sorted.filter((s) => archived.has(s.sessionId));
  if (archivedItems.length > 0) groups.push({ key: "archived", label: "Archived", items: archivedItems });

  return groups;
}

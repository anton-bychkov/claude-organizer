import { describe, it, expect } from "vitest";
import { buildGroups, bucketOf, splitByAge } from "../src/sessionsModel";
import type { SessionMeta } from "../src/types";

const now = new Date(2026, 5, 16, 15, 0, 0).getTime();
const startOfToday = new Date(2026, 5, 16, 0, 0, 0, 0).getTime();
const DAY = 86_400_000;

const s = (id: string, mtimeMs: number): SessionMeta =>
  ({ sessionId: id, mtimeMs, title: id, filePath: `/p/${id}.jsonl` });

describe("buildGroups", () => {
  it("puts pinned into a Pinned group first, mtime desc, excluded from date groups", () => {
    const sessions = [s("a", startOfToday + 10), s("b", startOfToday + 20)];
    const g = buildGroups(sessions, new Set(["a"]), now);
    expect(g[0].key).toBe("pinned");
    expect(g[0].items.map((x) => x.sessionId)).toEqual(["a"]);
    // "b" is today and not pinned
    expect(g[1].key).toBe("today");
    expect(g[1].items.map((x) => x.sessionId)).toEqual(["b"]);
  });

  it("orders date groups today/yesterday/prev7/prev30/older and omits empty ones", () => {
    const sessions = [
      s("today", startOfToday + 5),
      s("yd", startOfToday - DAY),
      s("old", startOfToday - 60 * DAY),
    ];
    const g = buildGroups(sessions, new Set<string>(), now);
    expect(g.map((x) => x.key)).toEqual(["today", "yesterday", "older"]);
    expect(g.map((x) => x.label)).toEqual(["Today", "Yesterday", "Older"]);
  });

  it("sorts items within a group mtime desc", () => {
    const sessions = [s("a", startOfToday + 1), s("b", startOfToday + 3), s("c", startOfToday + 2)];
    const g = buildGroups(sessions, new Set<string>(), now);
    expect(g[0].key).toBe("today");
    expect(g[0].items.map((x) => x.sessionId)).toEqual(["b", "c", "a"]);
  });

  it("returns [] for no sessions", () => {
    expect(buildGroups([], new Set<string>(), now)).toEqual([]);
  });
});

describe("bucketOf", () => {
  it("classifies today (including future)", () => {
    expect(bucketOf(startOfToday, now)).toBe("today");
    expect(bucketOf(now + DAY, now)).toBe("today");
  });
  it("classifies yesterday", () => {
    expect(bucketOf(startOfToday - 1, now)).toBe("yesterday");
    expect(bucketOf(startOfToday - DAY, now)).toBe("yesterday");
  });
  it("classifies previous 7 days", () => {
    expect(bucketOf(startOfToday - DAY - 1, now)).toBe("prev7");
    expect(bucketOf(startOfToday - 7 * DAY, now)).toBe("prev7");
  });
  it("classifies previous 30 days", () => {
    expect(bucketOf(startOfToday - 7 * DAY - 1, now)).toBe("prev30");
    expect(bucketOf(startOfToday - 30 * DAY, now)).toBe("prev30");
  });
  it("classifies older", () => {
    expect(bucketOf(startOfToday - 30 * DAY - 1, now)).toBe("older");
  });
});

describe("buildGroups custom groups", () => {
  const groupOf = (map: Record<string, string>) => (id: string): string | undefined => map[id];

  it("switches to group mode when any session has a group; alpha order, Ungrouped last", () => {
    const sessions = [s("a", startOfToday + 3), s("b", startOfToday + 2), s("c", startOfToday + 1)];
    const g = buildGroups(sessions, new Set<string>(), now, groupOf({ a: "Work", b: "Admin" }));
    expect(g.map((x) => x.label)).toEqual(["Admin", "Work", "Ungrouped"]);
    expect(g[2].items.map((i) => i.sessionId)).toEqual(["c"]);
  });

  it("keeps pinned in the Pinned group even in group mode", () => {
    const sessions = [s("a", startOfToday + 3), s("b", startOfToday + 2)];
    const g = buildGroups(sessions, new Set(["a"]), now, groupOf({ a: "Work", b: "Work" }));
    expect(g[0].key).toBe("pinned");
    expect(g[0].items.map((i) => i.sessionId)).toEqual(["a"]);
    expect(g[1].label).toBe("Work");
    expect(g[1].items.map((i) => i.sessionId)).toEqual(["b"]);
  });

  it("sorts items within a custom group mtime desc", () => {
    const sessions = [s("a", startOfToday + 1), s("b", startOfToday + 3), s("c", startOfToday + 2)];
    const g = buildGroups(sessions, new Set<string>(), now, groupOf({ a: "W", b: "W", c: "W" }));
    expect(g[0].items.map((i) => i.sessionId)).toEqual(["b", "c", "a"]);
  });

  it("stays in date mode when no session has a group", () => {
    const sessions = [s("a", startOfToday + 5)];
    const g = buildGroups(sessions, new Set<string>(), now, groupOf({}));
    expect(g[0].key).toBe("today");
  });

  it("shows declared groups even when empty, merged alphabetically with used ones", () => {
    const sessions = [s("a", startOfToday + 2), s("b", startOfToday + 1)];
    const g = buildGroups(sessions, new Set<string>(), now, groupOf({ a: "Work" }), new Set<string>(), ["Zeta", "Admin", "Work"]);
    expect(g.map((x) => x.key)).toEqual(["group:Admin", "group:Work", "group:Zeta", "ungrouped"]);
    expect(g[0].items).toEqual([]);
    expect(g[1].items.map((i) => i.sessionId)).toEqual(["a"]);
  });

  it("a declared group alone switches to group mode", () => {
    const g = buildGroups([s("a", startOfToday + 1)], new Set<string>(), now, groupOf({}), new Set<string>(), ["New"]);
    expect(g.map((x) => x.key)).toEqual(["group:New", "ungrouped"]);
  });
});

describe("splitByAge", () => {
  it("one bucket per distinct age, newest first, items mtime desc", () => {
    const items = [s("old", now - 9 * DAY), s("d1a", now - DAY - 5), s("d1b", now - DAY - 1), s("d2", now - 2 * DAY)];
    const b = splitByAge(items, now);
    expect(b.map((x) => x.label)).toEqual(["1 day", "2 days", "1 week"]);
    expect(b.map((x) => x.key)).toEqual(["1d", "2d", "1w"]);
    expect(b[0].items.map((i) => i.sessionId)).toEqual(["d1b", "d1a"]);
  });

  it("returns no buckets for an empty group", () => {
    expect(splitByAge([], now)).toEqual([]);
  });
});

describe("buildGroups archived", () => {
  it("moves archived sessions into a trailing Archived group, out of other groups", () => {
    const sessions = [s("a", startOfToday + 3), s("b", startOfToday + 2)];
    const g = buildGroups(sessions, new Set(["a"]), now, () => undefined, new Set(["a"]));
    expect(g.map((x) => x.key)).toEqual(["today", "archived"]);
    expect(g[0].items.map((i) => i.sessionId)).toEqual(["b"]);
    expect(g[1].items.map((i) => i.sessionId)).toEqual(["a"]);
  });
  it("omits the Archived group when nothing is archived", () => {
    const g = buildGroups([s("a", startOfToday + 1)], new Set<string>(), now);
    expect(g.some((x) => x.key === "archived")).toBe(false);
  });
});

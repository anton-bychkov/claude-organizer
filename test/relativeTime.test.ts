import { describe, it, expect } from "vitest";
import { formatRelative, formatRelativeLong } from "../src/relativeTime";

const now = 1_000_000_000_000;
const ago = (ms: number) => now - ms;
const SEC = 1000, MIN = 60 * SEC, HOUR = 60 * MIN, DAY = 24 * HOUR, WEEK = 7 * DAY;

describe("formatRelative", () => {
  it("shows 'now' under a minute", () => {
    expect(formatRelative(ago(30 * SEC), now)).toBe("now");
  });
  it("shows minutes", () => {
    expect(formatRelative(ago(5 * MIN), now)).toBe("5m");
  });
  it("shows hours", () => {
    expect(formatRelative(ago(3 * HOUR), now)).toBe("3h");
  });
  it("shows days", () => {
    expect(formatRelative(ago(2 * DAY), now)).toBe("2d");
  });
  it("shows weeks", () => {
    expect(formatRelative(ago(3 * WEEK), now)).toBe("3w");
  });
  it("shows months beyond ~4 weeks", () => {
    expect(formatRelative(ago(60 * DAY), now)).toBe("2mo");
  });
});

describe("formatRelativeLong", () => {
  it("spells out the same value as formatRelative, singular and plural", () => {
    expect(formatRelativeLong(ago(30 * SEC), now)).toBe("Just now");
    expect(formatRelativeLong(ago(1 * MIN), now)).toBe("1 minute");
    expect(formatRelativeLong(ago(5 * MIN), now)).toBe("5 minutes");
    expect(formatRelativeLong(ago(1 * HOUR), now)).toBe("1 hour");
    expect(formatRelativeLong(ago(1 * DAY), now)).toBe("1 day");
    expect(formatRelativeLong(ago(2 * DAY), now)).toBe("2 days");
    expect(formatRelativeLong(ago(1 * WEEK), now)).toBe("1 week");
    expect(formatRelativeLong(ago(60 * DAY), now)).toBe("2 months");
    expect(formatRelativeLong(ago(400 * DAY), now)).toBe("1 year");
  });
});

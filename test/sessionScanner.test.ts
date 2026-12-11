import { describe, it, expect, beforeEach, afterEach } from "vitest";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { titleOf, scanSessions } from "../src/sessionScanner";

function userText(text: string): string {
  return JSON.stringify({ type: "user", message: { role: "user", content: [{ type: "text", text }] } });
}
function userImage(): string {
  return JSON.stringify({ type: "user", message: { role: "user", content: [{ type: "image", source: { type: "base64", data: "AAA" } }] } });
}
function assistant(text: string): string {
  return JSON.stringify({ type: "assistant", message: { role: "assistant", content: [{ type: "text", text }] } });
}
function aiTitle(text: string): string {
  return JSON.stringify({ type: "ai-title", aiTitle: text, sessionId: "x" });
}
function customTitle(text: string): string {
  return JSON.stringify({ type: "custom-title", customTitle: text, sessionId: "x" });
}

describe("titleOf", () => {
  it("returns the first human text prompt", () => {
    const jsonl = [userText("Add a pin feature"), assistant("Sure")].join("\n");
    expect(titleOf(jsonl)).toBe("Add a pin feature");
  });
  it("skips image-only and system-injected user messages", () => {
    const jsonl = [
      userImage(),
      userText("<ide_opened_file>some file</ide_opened_file>"),
      userText("<system-reminder>noise</system-reminder>"),
      userText("Real question here"),
    ].join("\n");
    expect(titleOf(jsonl)).toBe("Real question here");
  });
  it("collapses whitespace and truncates long titles", () => {
    expect(titleOf(userText("a\t\t  b\n c"))).toBe("a b c");
    const long = "word ".repeat(40).trim();
    expect(titleOf(userText(long)).length).toBeLessThanOrEqual(60);
  });
  it("tolerates malformed lines", () => {
    const jsonl = ["{not json", userText("After bad line")].join("\n");
    expect(titleOf(jsonl)).toBe("After bad line");
  });
  it("returns empty string when no human prompt exists", () => {
    expect(titleOf([userImage(), assistant("hi")].join("\n"))).toBe("");
  });
  it("handles string content (not array)", () => {
    const jsonl = JSON.stringify({ type: "user", message: { role: "user", content: "Plain string prompt" } });
    expect(titleOf(jsonl)).toBe("Plain string prompt");
  });
});

describe("scanSessions", () => {
  let dir: string;
  beforeEach(() => { dir = fs.mkdtempSync(path.join(os.tmpdir(), "csp-")); });
  afterEach(() => { fs.rmSync(dir, { recursive: true, force: true }); });

  it("returns [] for a missing directory", async () => {
    expect(await scanSessions(path.join(dir, "nope"))).toEqual([]);
  });

  it("reads sessions and sorts by mtime descending with fallback titles", async () => {
    const older = path.join(dir, "11111111-1111-1111-1111-111111111111.jsonl");
    const newer = path.join(dir, "22222222-2222-2222-2222-222222222222.jsonl");
    fs.writeFileSync(older, userText("Older session"));
    fs.writeFileSync(newer, userImage()); // no human text -> fallback title
    fs.utimesSync(older, new Date(1000), new Date(1000));
    fs.utimesSync(newer, new Date(2000), new Date(2000));

    const out = await scanSessions(dir);
    expect(out.map((s) => s.sessionId)).toEqual([
      "22222222-2222-2222-2222-222222222222",
      "11111111-1111-1111-1111-111111111111",
    ]);
    expect(out[1].title).toBe("Older session");
    expect(out[0].title).toContain("22222222"); // fallback includes short id
    expect(out[1].filePath).toBe(older);
    expect(out[0].filePath).toBe(newer);
  });

  it("finds the title without needing the rest of a large file", async () => {
    const file = path.join(dir, "33333333-3333-3333-3333-333333333333.jsonl");
    const filler = assistant("x".repeat(100_000));
    fs.writeFileSync(file, [userText("Big session"), ...Array(50).fill(filler)].join("\n"));
    const out = await scanSessions(dir);
    expect(out[0].title).toBe("Big session");
  });

  it("prefers the latest custom title, then the latest AI title, then the first prompt", async () => {
    const file = path.join(dir, "55555555-5555-5555-5555-555555555555.jsonl");
    fs.writeFileSync(file, [userText("First prompt"), assistant("ok"), ""].join("\n"));
    expect((await scanSessions(dir))[0].title).toBe("First prompt");

    fs.appendFileSync(file, [aiTitle("Auto 1"), aiTitle("Auto 2"), ""].join("\n"));
    expect((await scanSessions(dir))[0].title).toBe("Auto 2");

    fs.appendFileSync(file, [customTitle("Mine 1"), aiTitle("Auto 3"), customTitle("Mine 2"), ""].join("\n"));
    expect((await scanSessions(dir))[0].title).toBe("Mine 2");
  });

  it("ignores title markers that only appear inside prompt text", async () => {
    const file = path.join(dir, "66666666-6666-6666-6666-666666666666.jsonl");
    fs.writeFileSync(file, userText('what is "custom-title"?') + "\n");
    expect((await scanSessions(dir))[0].title).toBe('what is "custom-title"?');
  });

  it("reads only appended bytes and starts over when a file is rewritten or removed", async () => {
    const file = path.join(dir, "44444444-4444-4444-4444-444444444444.jsonl");
    const cache = new Map();
    fs.writeFileSync(file, userImage() + "\n");
    expect((await scanSessions(dir, cache))[0].title).toContain("44444444");
    const offset = cache.get(file)!.offset;
    expect(offset).toBe(fs.statSync(file).size);

    fs.appendFileSync(file, userText("Prompt arrived later") + "\n" + customTitle("Renamed"));
    expect((await scanSessions(dir, cache))[0].title).toBe("Renamed"); // partial last line still counts
    expect(cache.get(file)!.offset).toBeGreaterThan(offset);

    fs.writeFileSync(file, userText("Rewritten") + "\n");
    expect((await scanSessions(dir, cache))[0].title).toBe("Rewritten");

    fs.rmSync(file);
    await scanSessions(dir, cache);
    expect(cache.size).toBe(0);
  });
});

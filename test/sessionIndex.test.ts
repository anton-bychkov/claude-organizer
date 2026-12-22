import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { SessionIndex } from "../src/sessionIndex";
import type { MementoLike } from "../src/types";

/** Round-trips values through JSON, like VS Code's real storage. */
function fakeMemento(): MementoLike & { writes: number } {
  const map = new Map<string, string>();
  return {
    writes: 0,
    get<T>(key: string, def: T): T { return map.has(key) ? JSON.parse(map.get(key)!) : def; },
    update(key: string, value: unknown): Thenable<void> {
      this.writes++;
      map.set(key, JSON.stringify(value));
      return Promise.resolve();
    },
  };
}

const prompt = (text: string) => JSON.stringify({ type: "user", message: { role: "user", content: text } }) + "\n";
const rename = (text: string) => JSON.stringify({ type: "custom-title", customTitle: text }) + "\n";

describe("SessionIndex", () => {
  let dir: string;
  let storage: ReturnType<typeof fakeMemento>;
  const file = (id: string) => path.join(dir, `${id}.jsonl`);
  const titles = async (index: SessionIndex) => (await index.get()).map((s) => s.title).sort();
  const nextScan = () => {
    let done!: () => void;
    const scanned = new Promise<void>((r) => { done = r; });
    return { scanned, onScanned: () => done() };
  };

  beforeEach(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), "csi-"));
    storage = fakeMemento();
  });
  afterEach(() => {
    fs.rmSync(dir, { recursive: true, force: true });
  });

  it("without a cache, waits for the full scan", async () => {
    fs.writeFileSync(file("a"), prompt("One"));
    const onScanned = vi.fn();
    expect(await titles(new SessionIndex(dir, storage, onScanned))).toEqual(["One"]);
    expect(onScanned).toHaveBeenCalledTimes(1);
  });

  it("with a cache, shows it at once and updates after the background scan", async () => {
    fs.writeFileSync(file("a"), prompt("One"));
    fs.writeFileSync(file("b"), prompt("Two"));
    await new SessionIndex(dir, storage, () => {}).get();

    // Changes made while VS Code was closed.
    fs.appendFileSync(file("a"), rename("One renamed"));
    fs.rmSync(file("b"));
    fs.writeFileSync(file("c"), prompt("Three"));

    const { scanned, onScanned } = nextScan();
    const index = new SessionIndex(dir, storage, onScanned);
    expect(await titles(index)).toEqual(["One", "Two"]);
    await scanned;
    expect(await titles(index)).toEqual(["One renamed", "Three"]);
  });

  it("ignores a cache saved for another directory", async () => {
    fs.writeFileSync(file("a"), prompt("One"));
    await new SessionIndex(dir, storage, () => {}).get();
    expect(await new SessionIndex(path.join(dir, "other"), storage, () => {}).get()).toEqual([]);
  });

  it("a scan requested during a scan sees changes made before the request", async () => {
    fs.writeFileSync(file("a"), prompt("One"));
    const index = new SessionIndex(dir, storage, () => {});
    const first = index.scan();
    fs.writeFileSync(file("b"), prompt("Two"));
    await Promise.all([first, index.scan(), index.scan()]);
    expect(await titles(index)).toEqual(["One", "Two"]);
  });

  it("rebuild re-reads content the incremental scan cannot notice", async () => {
    fs.writeFileSync(file("a"), prompt("One"));
    const index = new SessionIndex(dir, storage, () => {});
    await index.get();
    fs.writeFileSync(file("a"), prompt("Two")); // same size, different content
    await index.scan();
    expect(await titles(index)).toEqual(["One"]);
    await index.rebuild();
    expect(await titles(index)).toEqual(["Two"]);
  });

  it("throttles cache writes and flushes the pending one on dispose", async () => {
    fs.writeFileSync(file("a"), prompt("One"));
    const index = new SessionIndex(dir, storage, () => {});
    await index.get();
    expect(storage.writes).toBe(1);
    for (const t of ["x", "y", "z"]) {
      fs.appendFileSync(file("a"), rename(t));
      await index.scan();
    }
    expect(storage.writes).toBe(1);
    index.dispose();
    expect(storage.writes).toBe(2);
    expect(await titles(new SessionIndex(dir, storage, () => {}))).toEqual(["z"]);
  });
});

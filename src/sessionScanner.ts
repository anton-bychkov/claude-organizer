import * as fs from "node:fs/promises";
import { createReadStream } from "node:fs";
import * as readline from "node:readline";
import * as path from "node:path";
import type { SessionMeta } from "./types";

/** Never read more than this from the head of a transcript when looking for its title. */
const MAX_HEAD_BYTES = 8 * 1024 * 1024;

const SYSTEM_PREFIXES = ["<ide_opened_file>", "<ide_selection>", "<system-reminder>", "<command-name>", "<command-message>", "<local-command-stdout>"];
const MAX_TITLE = 60;

function extractText(content: unknown): string {
  if (typeof content === "string") return content;
  if (Array.isArray(content)) {
    return content
      .filter((c) => c && typeof c === "object" && (c as { type?: string }).type === "text")
      .map((c) => (c as { text?: string }).text ?? "")
      .join(" ");
  }
  return "";
}

function isSystemInjected(text: string): boolean {
  return SYSTEM_PREFIXES.some((p) => text.startsWith(p));
}

/** First human-typed prompt in a session transcript, or "" if none. */
export function titleOf(jsonlText: string): string {
  for (const line of jsonlText.split("\n")) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    let obj: any;
    try { obj = JSON.parse(trimmed); } catch { continue; }
    if (obj?.type !== "user" || obj?.message?.role !== "user") continue;
    const text = extractText(obj.message.content).replace(/\s+/g, " ").trim();
    if (!text || isSystemInjected(text)) continue;
    return text.length > MAX_TITLE ? text.slice(0, MAX_TITLE - 1) + "…" : text;
  }
  return "";
}

function fallbackTitle(sessionId: string): string {
  return `Session ${sessionId.slice(0, 8)}`;
}

/**
 * Title of a transcript file, reading it line by line and stopping at the first
 * human prompt. Transcripts can be tens of MB, so never load the whole file.
 */
async function titleFromFile(filePath: string): Promise<string> {
  const stream = createReadStream(filePath, { encoding: "utf8", end: MAX_HEAD_BYTES - 1 });
  const rl = readline.createInterface({ input: stream, crlfDelay: Infinity });
  try {
    for await (const line of rl) {
      const title = titleOf(line);
      if (title) return title;
    }
    return "";
  } finally {
    rl.close();
    stream.destroy();
  }
}

interface TitleCacheEntry { size: number; title: string }
/** filePath -> title found in it; reuse across scans so unchanged files are not re-read. */
export type TitleCache = Map<string, TitleCacheEntry>;

function needsTitleRead(entry: TitleCacheEntry | undefined, size: number): boolean {
  if (!entry) return true;
  if (entry.title) return false;               // the first prompt never changes
  if (entry.size >= MAX_HEAD_BYTES) return false; // head already fully searched
  return entry.size !== size;                  // grew: a prompt may have appeared
}

/** Scan a ~/.claude/projects/<encoded> directory into session metadata, mtime desc. */
export async function scanSessions(projectsDir: string, cache: TitleCache = new Map()): Promise<SessionMeta[]> {
  let entries: string[];
  try { entries = await fs.readdir(projectsDir); }
  catch { return []; }

  const out: SessionMeta[] = [];
  const seen = new Set<string>();
  for (const name of entries) {
    if (!name.endsWith(".jsonl")) continue;
    const sessionId = name.slice(0, -".jsonl".length);
    const full = path.join(projectsDir, name);
    try {
      const stat = await fs.stat(full);
      let entry = cache.get(full);
      if (needsTitleRead(entry, stat.size)) {
        entry = { size: stat.size, title: await titleFromFile(full) };
        cache.set(full, entry);
      }
      seen.add(full);
      const title = entry!.title || fallbackTitle(sessionId);
      out.push({ sessionId, mtimeMs: stat.mtimeMs, title, filePath: full });
    } catch { /* skip unreadable file */ }
  }
  for (const key of cache.keys()) if (!seen.has(key)) cache.delete(key);
  out.sort((a, b) => b.mtimeMs - a.mtimeMs);
  return out;
}

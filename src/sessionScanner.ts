import * as fs from "node:fs/promises";
import * as path from "node:path";
import type { SessionMeta } from "./types";

const SYSTEM_PREFIXES = ["<ide_opened_file>", "<ide_selection>", "<system-reminder>", "<command-name>", "<command-message>", "<local-command-stdout>"];
const MAX_TITLE = 60;
const READ_CHUNK = 1024 * 1024;

// Byte markers used to skip JSON.parse for the vast majority of transcript lines.
const CUSTOM_TITLE_MARK = Buffer.from('"custom-title"');
const AI_TITLE_MARK = Buffer.from('"ai-title"');
const USER_MARK = Buffer.from('"user"');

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

/** Title from a parsed transcript record if it is a human-typed prompt, else "". */
function promptTitle(obj: any): string {
  if (obj?.type !== "user" || obj?.message?.role !== "user") return "";
  const text = extractText(obj.message.content).replace(/\s+/g, " ").trim();
  if (!text || isSystemInjected(text)) return "";
  return text.length > MAX_TITLE ? text.slice(0, MAX_TITLE - 1) + "…" : text;
}

/** First human-typed prompt in a session transcript, or "" if none. */
export function titleOf(jsonlText: string): string {
  for (const line of jsonlText.split("\n")) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    let obj: any;
    try { obj = JSON.parse(trimmed); } catch { continue; }
    const title = promptTitle(obj);
    if (title) return title;
  }
  return "";
}

function fallbackTitle(sessionId: string): string {
  return `Session ${sessionId.slice(0, 8)}`;
}

/**
 * What is known about a transcript after reading it up to `offset` bytes.
 * Claude Code appends title records anywhere in the file:
 *   {"type":"custom-title","customTitle":"..."}  - title edited by the user
 *   {"type":"ai-title","aiTitle":"..."}          - auto-generated title
 * The latest record of each kind wins.
 */
export interface TranscriptState {
  mtimeMs: number;     // file last-modified at the last scan
  offset: number;      // bytes consumed, always at a line boundary
  customTitle: string;
  aiTitle: string;
  firstPrompt: string;
}
/** filePath -> transcript state; reused across scans so only appended bytes are read. */
export type TitleCache = Map<string, TranscriptState>;

function emptyState(): TranscriptState {
  return { mtimeMs: 0, offset: 0, customTitle: "", aiTitle: "", firstPrompt: "" };
}

function applyLine(state: TranscriptState, line: Buffer): void {
  const maybeTitle = line.includes(CUSTOM_TITLE_MARK) || line.includes(AI_TITLE_MARK);
  const maybePrompt = !state.firstPrompt && line.includes(USER_MARK);
  if (!maybeTitle && !maybePrompt) return;
  let obj: any;
  try { obj = JSON.parse(line.toString("utf8")); } catch { return; }
  if (obj?.type === "custom-title" && typeof obj.customTitle === "string") {
    state.customTitle = obj.customTitle.trim();
  } else if (obj?.type === "ai-title" && typeof obj.aiTitle === "string") {
    state.aiTitle = obj.aiTitle.trim();
  } else if (maybePrompt) {
    state.firstPrompt = promptTitle(obj);
  }
}

/**
 * Read `filePath` from `state.offset` to `end`, applying each line to `state`.
 * Only complete lines advance the offset; a trailing partial line is still
 * applied (applying a line twice is harmless) and re-read next time.
 */
async function readAppended(filePath: string, state: TranscriptState, end: number): Promise<void> {
  const fh = await fs.open(filePath, "r");
  try {
    const buf = Buffer.alloc(READ_CHUNK);
    let pos = state.offset;
    let lineStart = state.offset;
    let pending: Buffer[] = [];
    while (pos < end) {
      const { bytesRead } = await fh.read(buf, 0, Math.min(READ_CHUNK, end - pos), pos);
      if (bytesRead === 0) break;
      const chunk = buf.subarray(0, bytesRead);
      let from = 0;
      for (let nl = chunk.indexOf(10, from); nl !== -1; nl = chunk.indexOf(10, from)) {
        pending.push(chunk.subarray(from, nl));
        applyLine(state, pending.length === 1 ? pending[0] : Buffer.concat(pending));
        pending = [];
        from = nl + 1;
        lineStart = pos + from;
      }
      if (from < bytesRead) pending.push(Buffer.from(chunk.subarray(from))); // copy: buf is reused
      pos += bytesRead;
    }
    if (pending.length) applyLine(state, Buffer.concat(pending));
    state.offset = lineStart;
  } finally {
    await fh.close();
  }
}

function titleFromState(state: TranscriptState): string {
  return state.customTitle || state.aiTitle || state.firstPrompt;
}

/** Session metadata for everything in the cache, mtime desc. Does not touch the disk. */
export function sessionsFromCache(cache: TitleCache): SessionMeta[] {
  const out: SessionMeta[] = [];
  for (const [filePath, state] of cache) {
    const sessionId = path.basename(filePath, ".jsonl");
    out.push({ sessionId, mtimeMs: state.mtimeMs, title: titleFromState(state) || fallbackTitle(sessionId), filePath });
  }
  return out.sort((a, b) => b.mtimeMs - a.mtimeMs);
}

/**
 * Scan a ~/.claude/projects/<encoded> directory into session metadata, mtime desc.
 * Brings `cache` up to date, reading only what was appended since it was filled.
 */
export async function scanSessions(projectsDir: string, cache: TitleCache = new Map()): Promise<SessionMeta[]> {
  let entries: string[];
  try { entries = await fs.readdir(projectsDir); }
  catch { cache.clear(); return []; }

  const seen = new Set<string>();
  for (const name of entries) {
    if (!name.endsWith(".jsonl")) continue;
    const full = path.join(projectsDir, name);
    try {
      const stat = await fs.stat(full);
      let state = cache.get(full);
      if (!state || stat.size < state.offset) state = emptyState(); // new, or rewritten/truncated
      const next = { ...state, mtimeMs: stat.mtimeMs };
      if (stat.size > next.offset) await readAppended(full, next, stat.size);
      cache.set(full, next);
      seen.add(full);
    } catch { /* skip unreadable file */ }
  }
  for (const key of cache.keys()) if (!seen.has(key)) cache.delete(key);
  return sessionsFromCache(cache);
}

import type { MementoLike, SessionMeta } from "./types";
import { scanSessions, sessionsFromCache } from "./sessionScanner";
import type { TitleCache, TranscriptState } from "./sessionScanner";

const STORAGE_KEY = "sessionCache";
/** Bump when TranscriptState or title extraction changes, so old caches are dropped. */
const CACHE_VERSION = 1;
const SAVE_INTERVAL_MS = 10_000;

interface StoredCache {
  version: number;
  dir: string;
  entries: [string, TranscriptState][];
}

/**
 * The workspace's session list, backed by a cache that survives restarts.
 *
 * With a saved cache the list is available immediately and a background scan
 * brings it up to date; without one, the first `get()` waits for a full scan.
 * `onScanned` fires after every scan so the view can re-render.
 */
export class SessionIndex {
  private cache: TitleCache;
  private sessions: SessionMeta[] | undefined;
  private started = false;
  private running: Promise<void> | undefined;
  private queued: Promise<void> | undefined;
  private savedJson = "";
  private lastSaveMs = 0;
  private saveTimer: ReturnType<typeof setTimeout> | undefined;

  constructor(
    private readonly dir: string,
    private readonly storage: MementoLike,
    private readonly onScanned: () => void,
  ) {
    const stored = storage.get<StoredCache | undefined>(STORAGE_KEY, undefined);
    const usable = stored?.version === CACHE_VERSION && stored.dir === dir && Array.isArray(stored.entries);
    this.cache = new Map(usable ? stored.entries : []);
    if (usable) {
      this.savedJson = JSON.stringify(stored.entries);
      this.sessions = sessionsFromCache(this.cache);
    }
  }

  /** The current list. Waits for a scan only when there is nothing to show yet. */
  async get(): Promise<SessionMeta[]> {
    if (!this.started) void this.scan();
    if (!this.sessions) await this.running;
    return this.sessions ?? [];
  }

  /**
   * Bring the list up to date, reading only appended bytes. Scans never overlap:
   * a call made during a scan shares one follow-up scan, so the result always
   * reflects the disk as of the call or later.
   */
  scan(): Promise<void> {
    this.started = true;
    if (this.running) {
      this.queued ??= this.running.then(() => {
        this.queued = undefined;
        return this.scan();
      });
      return this.queued;
    }
    this.running = this.runScan().finally(() => { this.running = undefined; });
    return this.running;
  }

  /** Forget everything known about the transcripts and read them again in full. */
  rebuild(): Promise<void> {
    this.cache = new Map();
    return this.scan();
  }

  dispose(): void {
    if (this.saveTimer) this.save();
  }

  private async runScan(): Promise<void> {
    this.sessions = await scanSessions(this.dir, this.cache);
    this.scheduleSave();
    this.onScanned();
  }

  /** An active session changes every second; write the cache at most once per interval. */
  private scheduleSave(): void {
    if (this.saveTimer) return;
    const wait = this.lastSaveMs + SAVE_INTERVAL_MS - Date.now();
    if (wait <= 0) this.save();
    else this.saveTimer = setTimeout(() => this.save(), wait);
  }

  private save(): void {
    if (this.saveTimer) clearTimeout(this.saveTimer);
    this.saveTimer = undefined;
    const entries = [...this.cache];
    const json = JSON.stringify(entries);
    if (json === this.savedJson) return;
    this.savedJson = json;
    this.lastSaveMs = Date.now();
    const stored: StoredCache = { version: CACHE_VERSION, dir: this.dir, entries };
    // Losing a write is harmless: the next start just re-reads a little more.
    this.storage.update(STORAGE_KEY, stored).then(undefined, () => { this.savedJson = ""; });
  }
}

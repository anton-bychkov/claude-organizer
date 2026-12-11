import * as vscode from "vscode";
import * as os from "node:os";
import * as path from "node:path";
import { encodeProjectDir } from "./pathEncoder";
import { scanSessions } from "./sessionScanner";
import type { TitleCache } from "./sessionScanner";
import type { SessionMeta } from "./types";
import { PinStore } from "./pinStore";
import { NameStore } from "./nameStore";
import { EmojiStore, ColorStore, GroupStore, GroupListStore, ArchiveStore } from "./sessionStores";
import type { SessionStores } from "./sessionStores";
import { SessionsTreeProvider } from "./treeProvider";
import { registerCommands } from "./commands";
import { registerTabSync } from "./tabSync";

function projectsDirFor(workspacePath: string): string {
  return path.join(os.homedir(), ".claude", "projects", encodeProjectDir(workspacePath));
}

export function activate(context: vscode.ExtensionContext): void {
  const folder = vscode.workspace.workspaceFolders?.[0];
  const dir = folder ? projectsDirFor(folder.uri.fsPath) : undefined;

  const stores: SessionStores = {
    pins: new PinStore(context.globalState),
    names: new NameStore(context.globalState),
    emojis: new EmojiStore(context.globalState),
    colors: new ColorStore(context.globalState),
    groups: new GroupStore(context.globalState),
    groupList: new GroupListStore(context.workspaceState), // empty groups belong to this workspace's list
    archive: new ArchiveStore(context.globalState),
  };
  // Reuse titles between scans and never run two scans at once: busy projects
  // have hundreds of MB of transcripts and refreshes fire on every write.
  const titleCache: TitleCache = new Map();
  let inFlight: Promise<SessionMeta[]> | undefined;
  const load = (): Promise<SessionMeta[]> => {
    if (!dir) return Promise.resolve([]);
    if (!inFlight) inFlight = scanSessions(dir, titleCache).finally(() => { inFlight = undefined; });
    return inFlight;
  };
  const provider = new SessionsTreeProvider(load, stores);

  const treeView = vscode.window.createTreeView("claudeSessionOrganizer.sessions", {
    treeDataProvider: provider,
    dragAndDropController: provider,
    canSelectMany: true,
  });
  treeView.onDidExpandElement((e) => { if (e.element.kind === "group" || e.element.kind === "age") provider.setGroupExpanded(e.element.key, true); });
  treeView.onDidCollapseElement((e) => { if (e.element.kind === "group" || e.element.kind === "age") provider.setGroupExpanded(e.element.key, false); });
  context.subscriptions.push(treeView);

  // "Split by age" toggle: persisted, and mirrored into a context key that picks the title-bar icon.
  const SPLIT_KEY = "splitByAge";
  const applySplitByAge = (on: boolean) => {
    provider.setSplitByAge(on);
    void vscode.commands.executeCommand("setContext", "claudeSessionOrganizer.splitByAge", on);
  };
  applySplitByAge(context.globalState.get<boolean>(SPLIT_KEY, false));
  const setSplitByAge = async (on: boolean) => {
    await context.globalState.update(SPLIT_KEY, on);
    applySplitByAge(on);
  };
  context.subscriptions.push(
    vscode.commands.registerCommand("claudeSessionOrganizer.sessions.splitByAge", () => setSplitByAge(true)),
    vscode.commands.registerCommand("claudeSessionOrganizer.sessions.unsplitByAge", () => setSplitByAge(false)),
  );

  const tabSync = registerTabSync(context, stores.pins, provider);
  registerCommands(context, stores, provider, load, tabSync.track);

  if (dir) {
    const watcher = vscode.workspace.createFileSystemWatcher(
      new vscode.RelativePattern(dir, "*.jsonl"),
    );
    // An active Claude session appends to its transcript constantly; refresh at most once a second.
    let timer: ReturnType<typeof setTimeout> | undefined;
    const scheduleRefresh = () => {
      if (timer) return;
      timer = setTimeout(() => { timer = undefined; provider.refresh(); }, 1000);
    };
    watcher.onDidCreate(scheduleRefresh);
    watcher.onDidChange(scheduleRefresh);
    watcher.onDidDelete(scheduleRefresh);
    context.subscriptions.push(watcher, { dispose: () => { if (timer) clearTimeout(timer); } });
  }
}

export function deactivate(): void {}

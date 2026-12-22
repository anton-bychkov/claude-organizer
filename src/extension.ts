import * as vscode from "vscode";
import * as os from "node:os";
import * as path from "node:path";
import { encodeProjectDir } from "./pathEncoder";
import { SessionIndex } from "./sessionIndex";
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
  // The list comes from a cache saved per workspace; scans run in the background
  // and re-render the tree when they finish.
  const index = dir ? new SessionIndex(dir, context.workspaceState, () => provider.refresh()) : undefined;
  const load = async () => (index ? index.get() : []);
  const provider = new SessionsTreeProvider(load, stores);
  if (index) context.subscriptions.push(index);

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
  registerCommands(context, stores, provider, index, tabSync.track);

  if (dir && index) {
    const watcher = vscode.workspace.createFileSystemWatcher(
      new vscode.RelativePattern(dir, "*.jsonl"),
    );
    // An active Claude session appends to its transcript constantly; rescan at most once a second.
    let timer: ReturnType<typeof setTimeout> | undefined;
    const scheduleScan = () => {
      if (timer) return;
      timer = setTimeout(() => { timer = undefined; void index.scan(); }, 1000);
    };
    watcher.onDidCreate(scheduleScan);
    watcher.onDidChange(scheduleScan);
    watcher.onDidDelete(scheduleScan);
    context.subscriptions.push(watcher, { dispose: () => { if (timer) clearTimeout(timer); } });
  }
}

export function deactivate(): void {}

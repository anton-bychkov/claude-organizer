import * as vscode from "vscode";
import type { SessionMeta } from "./types";
import { buildGroups, splitByAge } from "./sessionsModel";
import { formatRelative } from "./relativeTime";
import { sessionLabel } from "./display";
import type { SessionStores } from "./sessionStores";
import { resolveDropAction, type DropTarget } from "./dropLogic";

const DND_MIME = "application/vnd.code.tree.claudeSessionOrganizer";

type Node =
  | { kind: "group"; key: string; label: string; children: SessionMeta[] }
  | { kind: "age"; key: string; groupKey: string; label: string; children: SessionMeta[] }
  | { kind: "session"; meta: SessionMeta; pinned: boolean; archived: boolean }
  | { kind: "empty"; label: string };

/**
 * Headers need an icon for layout, not just looks: under an icon-less parent VS Code
 * drops the arrow gutter of leaf rows, which glues their icons to the indent guide.
 */
function groupIcon(key: string): vscode.ThemeIcon {
  if (key.startsWith("group:")) return new vscode.ThemeIcon("folder");
  if (key === "pinned") return new vscode.ThemeIcon("pinned");
  if (key === "archived") return new vscode.ThemeIcon("archive");
  if (key === "ungrouped") return new vscode.ThemeIcon("inbox");
  return new vscode.ThemeIcon("calendar");
}

export class SessionsTreeProvider
  implements vscode.TreeDataProvider<Node>, vscode.TreeDragAndDropController<Node>
{
  private readonly _onDidChange = new vscode.EventEmitter<void>();
  readonly onDidChangeTreeData = this._onDidChange.event;

  readonly dragMimeTypes = [DND_MIME];
  readonly dropMimeTypes = [DND_MIME];

  /** Remembered per-group expand/collapse state (by group key). */
  private readonly expansion = new Map<string, boolean>();

  /** When on, every group gets a nested level per session age ("1 day", "1 week", ...). */
  private splitAge = false;

  constructor(
    private readonly load: () => Promise<SessionMeta[]>,
    private readonly stores: SessionStores,
    private readonly now: () => number = () => Date.now(),
  ) {}

  refresh(): void { this._onDidChange.fire(); }

  get splitByAge(): boolean { return this.splitAge; }
  setSplitByAge(on: boolean): void {
    if (this.splitAge === on) return;
    this.splitAge = on;
    this.refresh();
  }

  /** Record a group's expand/collapse so a refresh keeps it, instead of resetting to the default. */
  setGroupExpanded(key: string, expanded: boolean): void {
    this.expansion.set(key, expanded);
  }

  handleDrag(source: readonly Node[], dataTransfer: vscode.DataTransfer): void {
    const ids = source
      .filter((n): n is Extract<Node, { kind: "session" }> => n.kind === "session")
      .map((n) => n.meta.sessionId);
    if (ids.length > 0) dataTransfer.set(DND_MIME, new vscode.DataTransferItem(JSON.stringify(ids)));
  }

  async handleDrop(target: Node | undefined, dataTransfer: vscode.DataTransfer): Promise<void> {
    const item = dataTransfer.get(DND_MIME);
    if (!item) return;
    let ids: unknown;
    try { ids = JSON.parse(await item.asString()); } catch { return; }
    if (!Array.isArray(ids) || ids.length === 0) return;
    const dropTarget: DropTarget =
      !target ? undefined
        : target.kind === "group" ? { kind: "group", key: target.key }
          : target.kind === "age" ? { kind: "group", key: target.groupKey }
          : target.kind === "session" ? { kind: "session", group: this.stores.groups.get(target.meta.sessionId) }
            : undefined;
    const action = resolveDropAction(dropTarget);
    if (action.type === "ignore") return;
    for (const id of ids) {
      if (typeof id !== "string") continue;
      if (action.type === "set") await this.stores.groups.set(id, action.group);
      else await this.stores.groups.clear(id);
    }
    this.refresh();
  }

  getTreeItem(node: Node): vscode.TreeItem {
    if (node.kind === "empty") {
      return new vscode.TreeItem(node.label, vscode.TreeItemCollapsibleState.None);
    }
    if (node.kind === "group") {
      const def = node.key === "pinned" || node.key === "today";
      const expanded = this.expansion.get(node.key) ?? def;
      const state = expanded ? vscode.TreeItemCollapsibleState.Expanded : vscode.TreeItemCollapsibleState.Collapsed;
      const item = new vscode.TreeItem(`${node.label} (${node.children.length})`, state);
      item.id = node.key;
      item.contextValue = node.key.startsWith("group:") ? "customGroup" : "group";
      item.iconPath = groupIcon(node.key);
      return item;
    }
    if (node.kind === "age") {
      const expanded = this.expansion.get(node.key) ?? true;
      const state = expanded ? vscode.TreeItemCollapsibleState.Expanded : vscode.TreeItemCollapsibleState.Collapsed;
      const item = new vscode.TreeItem(`${node.label} (${node.children.length})`, state);
      item.id = node.key;
      item.contextValue = "ageBucket";
      item.iconPath = new vscode.ThemeIcon("history");
      return item;
    }
    const item = new vscode.TreeItem(sessionLabel(node.meta, this.stores), vscode.TreeItemCollapsibleState.None);
    item.id = node.meta.sessionId;
    if (!this.splitAge) item.description = formatRelative(node.meta.mtimeMs, this.now());
    item.tooltip = `${node.meta.title}\n${node.meta.sessionId}`;
    item.contextValue = node.archived ? "archivedSession" : node.pinned ? "pinnedSession" : "unpinnedSession";
    item.iconPath = new vscode.ThemeIcon(node.archived ? "archive" : node.pinned ? "pinned" : "comment-discussion");
    item.command = { command: "claudeSessionOrganizer.sessions.open", title: "Open Session", arguments: [node.meta.sessionId] };
    return item;
  }

  async getChildren(node?: Node): Promise<Node[]> {
    if (node) {
      if (node.kind === "group" && this.splitAge) {
        return splitByAge(node.children, this.now()).map((b) => ({
          kind: "age",
          key: `${node.key}/age:${b.key}`,
          groupKey: node.key,
          label: b.label,
          children: b.items,
        }));
      }
      if (node.kind === "group" || node.kind === "age") {
        const pinnedSet = new Set(this.stores.pins.list());
        const archivedSet = new Set(this.stores.archive.list());
        return node.children.map((meta) => ({
          kind: "session",
          meta,
          pinned: pinnedSet.has(meta.sessionId),
          archived: archivedSet.has(meta.sessionId),
        }));
      }
      return [];
    }
    const sessions = await this.load();
    if (sessions.length === 0) return [{ kind: "empty", label: "No sessions for this workspace" }];
    const groups = buildGroups(
      sessions,
      new Set(this.stores.pins.list()),
      this.now(),
      (id) => this.stores.groups.get(id),
      new Set(this.stores.archive.list()),
      this.stores.groupList.list(),
    );
    return groups.map((g) => ({ kind: "group", key: g.key, label: g.label, children: g.items }));
  }
}

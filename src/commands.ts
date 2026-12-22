import * as vscode from "vscode";
import { sessionLabel } from "./display";
import { formatRelative } from "./relativeTime";
import type { SessionIndex } from "./sessionIndex";
import type { SessionStores } from "./sessionStores";
import { SessionsTreeProvider } from "./treeProvider";

const OFFICIAL_OPEN = "claude-vscode.editor.open";
const OFFICIAL_NEW = "claude-vscode.newConversation";

/** Start a new Claude Code session via the official extension (with a fallback). */
export async function openNewSession(): Promise<void> {
  try {
    await vscode.commands.executeCommand(OFFICIAL_NEW);
  } catch {
    try {
      await vscode.commands.executeCommand(OFFICIAL_OPEN);
    } catch {
      void vscode.window.showErrorMessage(
        "Could not start a new session. Make sure the official Claude Code extension is installed and enabled.",
      );
    }
  }
}

/** Open a session by reusing the official Claude Code command. */
export async function openSession(sessionId: string): Promise<void> {
  try {
    await vscode.commands.executeCommand(OFFICIAL_OPEN, sessionId, undefined, vscode.ViewColumn.Active);
  } catch {
    void vscode.window.showErrorMessage(
      "Could not open the session. Make sure the official Claude Code extension is installed and enabled.",
    );
  }
}

export function registerCommands(
  context: vscode.ExtensionContext,
  stores: SessionStores,
  provider: SessionsTreeProvider,
  index: SessionIndex | undefined,
  track: (sessionId: string) => void,
): void {
  const { pins, names } = stores;
  const refresh = () => provider.refresh();
  const openAndTrack = async (id: string) => { await openSession(id); track(id); };
  context.subscriptions.push(
    vscode.commands.registerCommand("claudeSessionOrganizer.sessions.open", (sessionId: string) => openAndTrack(sessionId)),
    vscode.commands.registerCommand("claudeSessionOrganizer.sessions.new", () => openNewSession()),
    vscode.commands.registerCommand("claudeSessionOrganizer.sessions.refresh", () => index?.rebuild()),
    vscode.commands.registerCommand("claudeSessionOrganizer.sessions.pin", async (node: { meta?: { sessionId: string } }) => {
      if (node?.meta) { await pins.pin(node.meta.sessionId); refresh(); }
    }),
    vscode.commands.registerCommand("claudeSessionOrganizer.sessions.unpin", async (node: { meta?: { sessionId: string } }) => {
      if (node?.meta) { await pins.unpin(node.meta.sessionId); refresh(); }
    }),
    vscode.commands.registerCommand("claudeSessionOrganizer.sessions.rename", async (node: { meta?: { sessionId: string; title: string } }) => {
      if (!node?.meta) return;
      const current = names.get(node.meta.sessionId) ?? node.meta.title ?? "";
      const input = await vscode.window.showInputBox({ value: current, prompt: "Rename session (leave empty to reset)" });
      if (input === undefined) return;
      if (input.trim() === "") await names.clear(node.meta.sessionId);
      else await names.set(node.meta.sessionId, input);
      refresh();
    }),
    vscode.commands.registerCommand("claudeSessionOrganizer.sessions.delete", async (node: { meta?: { sessionId: string; title: string; filePath: string } }) => {
      if (!node?.meta) return;
      const label = names.get(node.meta.sessionId) ?? node.meta.title ?? node.meta.sessionId;
      const pick = await vscode.window.showWarningMessage(
        `Delete session "${label}"? It will be moved to the trash.`,
        { modal: true },
        "Delete",
      );
      if (pick !== "Delete") return;
      try {
        await vscode.workspace.fs.delete(vscode.Uri.file(node.meta.filePath), { useTrash: true });
        await pins.unpin(node.meta.sessionId);
        await names.clear(node.meta.sessionId);
        await stores.emojis.clear(node.meta.sessionId);
        await stores.colors.clear(node.meta.sessionId);
        await stores.groups.clear(node.meta.sessionId);
        await stores.archive.remove(node.meta.sessionId);
      } catch (e) {
        void vscode.window.showErrorMessage(`Could not delete session: ${e instanceof Error ? e.message : String(e)}`);
      }
      await index?.scan(); // drops the deleted file from the list and re-renders
    }),
    vscode.commands.registerCommand("claudeSessionOrganizer.sessions.copyId", async (node: { meta?: { sessionId: string } }) => {
      if (node?.meta) await vscode.env.clipboard.writeText(node.meta.sessionId);
    }),
    vscode.commands.registerCommand("claudeSessionOrganizer.sessions.copyPath", async (node: { meta?: { filePath: string } }) => {
      if (node?.meta) await vscode.env.clipboard.writeText(node.meta.filePath);
    }),
    vscode.commands.registerCommand("claudeSessionOrganizer.sessions.search", async () => {
      const sessions = (await index?.get()) ?? [];
      if (sessions.length === 0) {
        void vscode.window.showInformationMessage("No sessions to search.");
        return;
      }
      const items = sessions.map((sm) => ({
        label: sessionLabel(sm, stores),
        description: formatRelative(sm.mtimeMs, Date.now()),
        sessionId: sm.sessionId,
      }));
      const pick = await vscode.window.showQuickPick(items, { placeHolder: "Search sessions by name" });
      if (pick) await openAndTrack(pick.sessionId);
    }),
    vscode.commands.registerCommand("claudeSessionOrganizer.sessions.setColor", async (node: { meta?: { sessionId: string } }) => {
      if (!node?.meta) return;
      const options = [
        { label: "🔴 Red", value: "🔴" },
        { label: "🟠 Orange", value: "🟠" },
        { label: "🟡 Yellow", value: "🟡" },
        { label: "🟢 Green", value: "🟢" },
        { label: "🔵 Blue", value: "🔵" },
        { label: "🟣 Purple", value: "🟣" },
        { label: "🟤 Brown", value: "🟤" },
        { label: "None", value: "" },
      ];
      const pick = await vscode.window.showQuickPick(options, { placeHolder: "Set session color" });
      if (!pick) return;
      await stores.colors.set(node.meta.sessionId, pick.value);
      refresh();
    }),
    vscode.commands.registerCommand("claudeSessionOrganizer.sessions.setEmoji", async (node: { meta?: { sessionId: string } }) => {
      if (!node?.meta) return;
      const current = stores.emojis.get(node.meta.sessionId) ?? "";
      const input = await vscode.window.showInputBox({ value: current, prompt: "Set emoji (leave empty to clear)" });
      if (input === undefined) return;
      await stores.emojis.set(node.meta.sessionId, input);
      refresh();
    }),
    vscode.commands.registerCommand("claudeSessionOrganizer.sessions.setGroup", async (node: { meta?: { sessionId: string } }) => {
      if (!node?.meta) return;
      const id = node.meta.sessionId;
      const existing = [...new Set([...Object.values(stores.groups.all()), ...stores.groupList.list()])].sort();
      const CREATE = "$(add) Create new group…";
      const REMOVE = "$(close) Remove from group";
      const picks = [...existing, CREATE, ...(stores.groups.get(id) ? [REMOVE] : [])];
      const choice = await vscode.window.showQuickPick(picks, { placeHolder: "Set session group" });
      if (choice === undefined) return;
      if (choice === REMOVE) {
        await stores.groups.clear(id);
      } else if (choice === CREATE) {
        const name = await vscode.window.showInputBox({ prompt: "New group name" });
        if (name === undefined || name.trim() === "") return;
        await stores.groups.set(id, name);
      } else {
        await stores.groups.set(id, choice);
      }
      refresh();
    }),
    vscode.commands.registerCommand("claudeSessionOrganizer.sessions.newGroup", async () => {
      const taken = new Set([...Object.values(stores.groups.all()), ...stores.groupList.list()]);
      const input = await vscode.window.showInputBox({
        prompt: "New group name",
        validateInput: (v) => (taken.has(v.trim()) ? "A group with this name already exists" : undefined),
      });
      const name = input?.trim();
      if (!name || taken.has(name)) return;
      await stores.groupList.add(name);
      refresh();
    }),
    vscode.commands.registerCommand("claudeSessionOrganizer.sessions.deleteGroup", async (node: { kind?: string; key?: string; children?: unknown[] }) => {
      if (node?.kind !== "group" || !node.key?.startsWith("group:")) return;
      const name = node.key.slice("group:".length);
      const count = node.children?.length ?? 0;
      if (count > 0) {
        const ok = await vscode.window.showWarningMessage(
          `Delete group "${name}"? Its ${count} session(s) will move to Ungrouped; the sessions themselves are kept.`,
          { modal: true },
          "Delete Group",
        );
        if (ok !== "Delete Group") return;
      }
      // Group names are shared across workspaces; only ungroup this workspace's sessions.
      const here = new Set(((await index?.get()) ?? []).map((s) => s.sessionId));
      for (const [id, group] of Object.entries(stores.groups.all())) {
        if (group === name && here.has(id)) await stores.groups.clear(id);
      }
      await stores.groupList.remove(name);
      refresh();
    }),
    vscode.commands.registerCommand("claudeSessionOrganizer.sessions.archive", async (node: { meta?: { sessionId: string } }) => {
      if (node?.meta) { await stores.archive.add(node.meta.sessionId); refresh(); }
    }),
    vscode.commands.registerCommand("claudeSessionOrganizer.sessions.unarchive", async (node: { meta?: { sessionId: string } }) => {
      if (node?.meta) { await stores.archive.remove(node.meta.sessionId); refresh(); }
    }),
  );
}

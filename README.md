# Claude Session Organizer

**English** | [简体中文](README.zh-CN.md)

[![VS Marketplace](https://img.shields.io/visual-studio-marketplace/v/sssooonnnggg.claude-session-organizer?label=VS%20Marketplace&color=D97757)](https://marketplace.visualstudio.com/items?itemName=sssooonnnggg.claude-session-organizer)
[![Installs](https://img.shields.io/visual-studio-marketplace/i/sssooonnnggg.claude-session-organizer)](https://marketplace.visualstudio.com/items?itemName=sssooonnnggg.claude-session-organizer)
[![License: MIT](https://img.shields.io/badge/License-MIT-green.svg)](LICENSE)

Quality-of-life enhancements for the official [Claude Code](https://marketplace.visualstudio.com/items?itemName=anthropic.claude-code) VSCode extension. Browse, pin, search, rename, color-code, and group your Claude Code sessions from a dedicated sidebar.

> **Unofficial, community add-on** — not affiliated with Anthropic. It runs alongside the official Claude Code extension and never modifies its files.

![Sessions sidebar](media/screenshots/sessions.png)

## Features

- 📌 **Pin** important sessions to a top group so they never get buried by newer ones.
- 🗂️ **Date grouping** — Today / Yesterday / Previous 7 Days / Previous 30 Days / Older.
- 🕒 **Split by age** — a title-bar toggle that adds a level inside every group (and custom group) with one node per age ("2 hours", "1 day", "3 weeks", …); rows then drop their age label.
- 📁 **Custom groups** — organize sessions into your own groups; once you use them, the list groups by them (Pinned → your groups → Ungrouped) instead of by date. Create an empty group with the **New Group** button in the view title, and delete one from its row (its sessions move to Ungrouped).
- 🎨 **Color dots** and 😀 **emoji** per session, shown at the start of the label.
- 🔍 **Search** sessions by name (search icon, or "Search Sessions" in the command palette).
- ✏️ **Rename** sessions, 🗑️ **delete** them (to the trash), and 📋 **copy** their ID / transcript path.
- 🖱️ **Open** a session with one click — it reuses the official extension's own open command, so it opens exactly as it would natively.
- 🔄 Auto-refreshes as sessions change, plus a manual refresh button.
- 🔗 **Pin sync** — pinning a session's editor tab also pins it in the list (one-way).
- 🖐️ **Drag** a session onto a group (or Ungrouped) to organize it; group headers show a count.
- 🗄️ **Archive** sessions into a collapsed group at the bottom (their settings are kept); unarchive to restore.
- ➕ **New Session** button in the view title to start a fresh Claude Code session.

## Requirements

The official **Claude Code** extension (`anthropic.claude-code`) must be installed and enabled — this extension reuses its "open session" command.

## Install

Search **"Claude Session Organizer"** in the VS Code Extensions view, or install from the [Marketplace](https://marketplace.visualstudio.com/items?itemName=sssooonnnggg.claude-session-organizer).

Then click the **pushpin icon** in the activity bar, open a workspace where you've used Claude Code, and your sessions appear. Hover a row for inline actions (rename, pin, delete); right-click for color, emoji, group, and copy.

## How it works

It reads Claude Code's local session transcripts from `~/.claude/projects/<encoded-workspace>/*.jsonl` (read-only) to build the list, and shows each session under the same title as the Claude Code tab: the title you set there, else Claude's auto-generated title, else the first prompt. A name set in this extension overrides it. The list is cached, so after a restart it shows immediately while a background scan picks up what changed; the refresh button re-reads everything from scratch. Your pins, names, colors, emojis, and groups are stored in this extension's own VS Code storage.

## Privacy

Everything stays on your machine. It only reads local files under `~/.claude/projects`, stores its settings locally, and makes **no network requests**.

## Roadmap

This extension is a home for small Claude Code enhancements. Ideas under consideration: export a session to Markdown, an all-projects view, sort options, and localization. Suggestions and bug reports welcome via [issues](https://github.com/sssooonnnggg/claude-session-organizer/issues).

## License

[MIT](LICENSE)

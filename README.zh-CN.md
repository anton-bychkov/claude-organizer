# Claude Session Organizer

[English](README.md) | **简体中文**

[![VS Marketplace](https://img.shields.io/visual-studio-marketplace/v/sssooonnnggg.claude-session-organizer?label=VS%20Marketplace&color=D97757)](https://marketplace.visualstudio.com/items?itemName=sssooonnnggg.claude-session-organizer)
[![Installs](https://img.shields.io/visual-studio-marketplace/i/sssooonnnggg.claude-session-organizer)](https://marketplace.visualstudio.com/items?itemName=sssooonnnggg.claude-session-organizer)
[![License: MIT](https://img.shields.io/badge/License-MIT-green.svg)](LICENSE)

为官方 [Claude Code](https://marketplace.visualstudio.com/items?itemName=anthropic.claude-code) VSCode 扩展提供的实用增强。在专属侧边栏里浏览、置顶、搜索、重命名、配色、分组你的 Claude Code 会话。

> **非官方、社区插件** —— 与 Anthropic 无关。它与官方 Claude Code 扩展并存，不修改其任何文件。

![会话侧边栏](media/screenshots/sessions.png)

## 功能

- 📌 **置顶**重要会话到顶部分组，不再被新会话冲走。
- 🗂️ **日期分组** —— Today / Yesterday / Previous 7 Days / Previous 30 Days / Older。
- 🕒 **按时长细分** —— 标题栏开关，在每个分组（含自定义分组）内再加一层，按会话时长分成节点（"2 hours"、"1 day"、"3 weeks" 等）；开启后行内不再显示时长。
- 📁 **自定义分组** —— 把会话归入你自己的分组；一旦使用，列表就按分组显示（Pinned → 你的分组 → Ungrouped），替代日期分组。可用视图标题栏的 **New Group** 按钮创建空分组，并在分组行上删除它（其中的会话移到 Ungrouped）。
- 🎨 **彩色圆点** 和 😀 **emoji**，显示在标签头部。
- 🔍 **按名字搜索**会话（搜索图标，或命令面板里的 "Search Sessions"）。
- ✏️ **重命名**、🗑️ **删除**（移到回收站）、📋 **复制** id / transcript 路径。
- 🖱️ 单击**打开**会话 —— 复用官方扩展自带的打开命令，打开方式与原生完全一致。
- 🔄 会话变化时自动刷新，另有手动刷新按钮。
- 🔗 **置顶同步** —— pin 会话的编辑器 tab 时，列表里也会自动置顶（单向）。
- 🖐️ 把会话**拖到**某个组（或 Ungrouped）即可归组；组标题显示数量。
- 🗄️ 把会话**归档**到底部折叠的分组（原有设置保留）；取消归档可还原。
- ➕ 视图标题栏的**新建会话**按钮，一键开一个新的 Claude Code 会话。
- ➕ 视图标题栏的**新建会话**按钮，一键开一个新的 Claude Code 会话。

## 前置要求

需安装并启用官方 **Claude Code** 扩展（`anthropic.claude-code`）—— 本插件复用它的"打开会话"命令。

## 安装

在 VS Code 扩展面板搜索 **"Claude Session Organizer"**，或从 [Marketplace](https://marketplace.visualstudio.com/items?itemName=sssooonnnggg.claude-session-organizer) 安装。

然后点击活动栏的**图钉图标**，打开一个你用过 Claude Code 的工程，会话即会出现。悬停某行可用行内操作（重命名、置顶、删除）；右键可设置颜色、emoji、分组以及复制。

## 工作原理

本插件以**只读**方式读取 Claude Code 的本地会话记录 `~/.claude/projects/<编码后的工程路径>/*.jsonl` 来生成列表，并显示与 Claude Code 标签页相同的标题：优先使用你在那里设置的标题，其次是 Claude 自动生成的标题，最后是第一条输入。在本扩展中设置的名字会覆盖它。列表会被缓存：重启后立即显示，同时在后台扫描并更新变化的内容；刷新按钮会从头重新读取全部记录。你的置顶、名字、颜色、emoji、分组都保存在本扩展自己的 VS Code 存储里。

## 隐私

所有数据都留在本地。本插件只读取 `~/.claude/projects` 下的本地文件，设置存在本地，**不发起任何网络请求**。

## 路线图

本扩展是一系列 Claude Code 小增强的集合。正在考虑：导出会话为 Markdown、全工程视图、排序选项、本地化等。欢迎通过 [issues](https://github.com/sssooonnnggg/claude-session-organizer/issues) 提建议或反馈问题。

## 许可证

[MIT](LICENSE)

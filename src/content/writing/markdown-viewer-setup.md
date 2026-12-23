---
title: Set up a workspace viewer for OpenClaw
description: Browse and edit your OpenClaw workspace files from any device. Tailscale + a tiny Python server. No cloud, no port forwarding.
date: 2026-03-04
kind: guide
section: guides
tags: [agents, openclaw]
diagram: workspace
---

- **File Browser:** Navigate your whole workspace in a clean web UI
- **Rendered Markdown:** Syntax highlighting, tables, table of contents
- **In-Browser Editing:** Edit and save files directly from your phone
- **Live Reload:** See when your AI edits a file, one tap to refresh

> **What you need**
>
> A machine running OpenClaw (Mac Mini, VPS, etc.), Python 3, and Tailscale on all devices you want to access from.

## Part 1 (agent): Send to your AI agent

Send your OpenClaw / Claude agent this message. It will fetch the instructions and set everything up automatically.

**Send this to your AI agent:**

```text
Follow the setup instructions at https://www.alexyao.me/guides/markdown-viewer-setup.md
```

That's it. The [.md file](/guides/markdown-viewer-setup.md) contains step-by-step instructions your AI agent can read and execute: install dependencies, write the server script, set up persistence (systemd or launchd), and verify it's running.

> **What the agent does**
>
> 1. **Installs** the Python markdown library
> 2. **Creates** the server script (~150 lines of Python)
> 3. **Configures** persistence (auto-start on reboot)
> 4. **Starts** the server and verifies it's running
> 5. **Reports** the Tailscale IP and access URL

## Part 2 (you): Connect your devices

Your agent handles the server. You just connect your other devices to the same Tailscale network.

### 1. Install Tailscale everywhere

Sign in with the **same account** on each device.

| Device | Install |
|---|---|
| Mac Mini (host) | `brew install tailscale` or [download](https://tailscale.com/download/mac) |
| MacBook | `brew install tailscale` or [download](https://tailscale.com/download/mac) |
| iPhone | [App Store](https://apps.apple.com/app/tailscale/id1470499037) |

### 2. Verify devices see each other

```bash
tailscale status
```

All devices should appear with `100.x.x.x` addresses. Note your host machine's IP.

### 3. Open the viewer

```text
https://[YOUR-MACHINE].[YOUR-TAILNET].ts.net
```

Your agent binds the server strictly to `127.0.0.1`, publishes it privately through `tailscale serve`, and protects reads and writes with a 32-byte `MD_TOKEN`. Sign in once with the token your agent generated.

### 4. Bookmark it

**iPhone:** Safari > Share > Add to Home Screen<br>
**MacBook:** Bookmark in your browser

## How it works

```text
┌─────────────┐                    ┌──────────────────┐
│   iPhone    │                    │   Host Machine   │
│   MacBook   │ ── Tailscale ───>  │   md-server.py   │
│             │    encrypted       │   ~/clawd/       │
└─────────────┘                    └──────────────────┘
```

- Python reads your workspace and renders markdown as styled HTML
- Server binds only to `127.0.0.1` and publishes privately through `tailscale serve`
- Reads and edits require your generated `MD_TOKEN` (plus CSRF validation on saves)
- Live reload detects when your AI agent changes a file
- Nothing is exposed to the public internet

## Troubleshooting

| Problem | Fix |
|---|---|
| Can't connect from other devices | Is Tailscale running? `tailscale status` |
| Can ping but page won't load | Is the server running? `curl http://localhost:8787` |
| Import error on startup | `pip3 install markdown` |
| Port already in use | `lsof -i :8787` |
| Files not showing | Check `MD_ROOT` env var |

## Resources

| File | Description |
|---|---|
| [Setup instructions (.md)](/guides/markdown-viewer-setup.md) | AI-readable instructions with full script inline |

> **About this guide**
>
> Built by [Alex Yao](/). The whole viewer is ~150 lines of Python. Part of the [OpenClaw](https://github.com/openclaw/openclaw) ecosystem.

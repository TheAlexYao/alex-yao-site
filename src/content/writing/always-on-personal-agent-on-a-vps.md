---
title: Running an Always-On Personal Agent on a $5 VPS
description: How to move past single chat tabs with a hardened Linux VPS, a five-level permission ladder, and shared Markdown memory across your Mac, server, and phone.
date: 2026-10-08
updated: 2026-12-24
kind: guide
section: guides
tags: [agents, security]
diagram: security
relatedProduct: personal-agent-os-setup
---

Browser chat tabs are fine for one-off answers and terrible for running recurring work. Close the tab and your context disappears. Close your laptop and every local script stops. Within a week, you are back to being human glue: pasting the same background into fresh chats, re-explaining your rules, and manually triggering every morning check.

Moving past chat tabs does not require a giant prompt or an expensive cloud stack. It takes four plain pieces: a $5 a month Linux VPS, a private network tunnel, a messaging bridge you can reach from your phone, and a small folder of Markdown files that hold your rules and current state.

## Why a $5 Linux VPS beats running on your laptop

Running a persistent agent on your laptop is a useful rehearsal, not a production setup. Laptops sleep, switch Wi-Fi networks, and lose background processes when you close the lid. A small Ubuntu 24.04 VPS stays online 24/7 for roughly $5 a month.

Rent a bare box and skip every checkout upsell: no control panel, no managed add-ons, no bloated bundles. A clean server with `git`, `curl`, and `systemd` has everything you need.

Here is the minimal architecture:

```text
  [ Your Phone ]                        [ Your Mac / Laptop ]
        |                                         |
        | Telegram / messaging bot                | SSH over Tailscale
        | (locked to your numeric User ID)        | (no public SSH port)
        v                                         v
+-------------------------------------------------------------------+
|                   Ubuntu 24.04 VPS (~$5/month)                    |
|                                                                   |
|  +-----------------------+      +------------------------------+  |
|  |  Persistent Agent     |<---->|  Markdown Context Folder     |  |
|  |  (systemd + linger)   |      |  rules.md / projects.md /    |  |
|  +-----------+-----------+      |  decisions.md / voice.md     |  |
|              |                  +------------------------------+  |
|              v                                                    |
|  +-----------------------+      +------------------------------+  |
|  |  Scheduled Checks     |      |  Secrets (.env, chmod 600)   |  |
|  |  (cron / timers)      |      |  outside workspace & git     |  |
|  +-----------------------+      +------------------------------+  |
+-------------------------------------------------------------------+
```

Three setup habits prevent most early failures:

1. **Keep the service alive after you disconnect.** Enable linger (`loginctl enable-linger <user>`) and register the agent gateway as a `systemd` service. Without linger, Linux shuts down user-level background processes the moment your SSH session ends.
2. **Isolate secrets from prompts and git.** Put your model API keys and bot tokens in one `.env` file outside your working folder, lock it with `chmod 600`, and never paste raw keys into chat or commit them to a repository. Restart the gateway service whenever you update a key, because most gateways load `.env` only at startup.
3. **Lock access before adding real tools.** Restrict the messaging bot to your own numeric user ID so strangers cannot talk to your server. Put SSH behind Tailscale, verify SSH key login in a second terminal before turning off password authentication, and turn on `ufw`. For the full hardening checklist and automated 11pm checks, see [my nightly VPS security audit guide](/guides/nightly-vps-security-audit/).

To verify the box is truly always-on, run one real test: close your editor, shut your laptop lid, open Telegram on your phone, and send a read-only check asking for the server hostname and workspace directory without editing any files. If it replies cleanly from the VPS while your laptop is dark, the foundation works.

## The five-level permission ladder

The fastest way to regret an always-on agent is handing it write access to email, calendars, or repositories on day one. Every recurring job starts at zero and earns permission independently. One job reaching autopilot does not promote the others.

| Level | Mode | What the agent does | Evidence needed to climb |
|---|---|---|---|
| **0** | Off | Nothing. You do the job manually or keep it paused. | A stable, recurring task is chosen and documented. |
| **1** | Read | Reads sources, checks status, and sends summaries. | Reports consistently match what you see in the real tools. |
| **2** | Draft | Prepares outputs (draft replies, summaries, pull requests) without sending or publishing. | Roughly a week of drafts approved with few or no edits, with every correction turned into a written rule. |
| **3** | Batch approval | Runs a scoped routine or batch you approved upfront within written limits, then sends a daily log. | Multiple weeks with zero surprises plus your explicit sign-off. |
| **4** | Autopilot | Operates inside written limits and escalates exceptions to you. | Weekly spot-checks and a monthly permission review stay active. |

Two rules keep this ladder honest:

- **Any surprise drops that job back one level.** If a Level 3 routine does something you did not expect, demote it to Level 2, fix the written rule that allowed the mistake, and make it earn the promotion again.
- **Tool credentials are not job permissions.** An OAuth token or API key often grants broader write scope than you want a new job to use. Keep high-stakes actions (external messages, payments, deletions, access changes) behind explicit human approval in your standing rules, even when the underlying integration supports them.

The reliable order for any workflow is: run it once manually, fix the output, save the steps as a repeatable procedure, test it under Draft approval, and only then attach a schedule. Schedule preparation work (morning digests, log audits, draft queues) long before you schedule external actions.

## Replace prompt blobs with plain Markdown context

Most people try to make a persistent agent smarter by writing a sprawling, multi-page system prompt. Within a month, that prompt is stale, contradictory, and painful to edit.

A better pattern is a short standing instruction that points every session at a small folder of plain Markdown files. Those files win over chat history and built-in model memory whenever there is a conflict.

Start with four files:

- **`rules.md`:** Standing boundaries, approval gates, secret-handling rules, and the gap rule. The gap rule is non-negotiable: when the agent cannot verify a fact in your files or connected tools, it writes `[GAP]` and names where it looked instead of guessing.
- **`projects.md`:** Active projects, what is parked, and one concrete next step per active item. Keeping parked work explicitly listed stops agents from reviving dead experiments because of old commits.
- **`decisions.md`:** Dated owner decisions that override older summaries, threads, or activity logs.
- **`voice.md`:** Real examples of how you write, plus a short list of words and habits to avoid. Without real samples, every drafted message sounds like generic corporate copy.

When you correct a draft, do not leave the lesson buried inside a Telegram thread. Update `rules.md` or `voice.md` once so the fix sticks on every future run.

## December 2026 update: one shared context vault across Mac, VPS, and phone

Running the VPS solved the laptop-closed problem in October, then exposed a second bottleneck: split state. A priority change I made during a coding session on my Mac did not reach the background agent on the VPS. A decision I texted from my phone stayed trapped in chat history. I was repeating myself across three machines.

The fix was separating operating memory from every individual agent and chat app. Instead of keeping separate notes on the server, laptop, and phone, everything now reads from one git-synced Markdown vault split into four durable layers: personal rules and voice, current direction and decisions, project knowledge and outcomes, and reusable skills and prompts.

```text
  Decision stated once (Mac terminal, phone chat, or VPS bot)
                           |
                           v
           Shared Markdown Vault (git-synced)
           rules.md | decisions.md | projects/
          /                |                 \
         v                 v                  v
   Local coding       $5 VPS cron        Phone messaging
   agents (Mac)     & daily briefs           bridge
```

Now, stating a decision once updates every surface on the next run. When I park a project or tighten an approval rule, the VPS bot and my local coding agents see the exact same file. It also keeps the setup portable: models and chat interfaces change every few months, while a folder of plain Markdown files survives every swap.

If you want to build this over a weekend, keep the scope tight. Spin up one $5 Ubuntu VPS, lock SSH behind keys and Tailscale, add `rules.md`, `projects.md`, and `decisions.md`, and run one read-only morning brief for five days before giving the agent a single write permission.

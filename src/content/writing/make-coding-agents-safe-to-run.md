---
title: How to Make Coding Agents Safe to Run Without Babysitting Every Click
description: Set hard approval boundaries, isolate work in git worktrees, and vet third-party skills so coding agents ship fast without breaking production or leaking secrets.
date: 2026-07-08
updated: 2026-12-24
kind: guide
section: guides
tags: [agents, security]
diagram: security
relatedProduct: personal-agent-os-setup
---

Clicking "Allow" 40 times in a row does not make a coding agent safer. It trains you to hammer Enter on autopilot until a destructive delete, a force push, or a bad deploy slips through.

I stopped babysitting every tool call after watching builders lose entire directories to one unreviewed shell command. Real safety comes from four concrete controls: a clean split between reversible local work and irreversible external actions, a deterministic pre-run command guard, strict secret hygiene, and git worktrees that isolate each task.

## Why approval fatigue breaks security

Default permission prompts treat a harmless `git status` and a destructive `rm -rf` as the same interruption. When an agent asks permission to read a file, run a test suite, format code, and edit a component, you stop reading after the sixth popup.

By prompt 35, your thumb hits approve before your brain parses the command. You end up with the worst of both worlds: slow execution and weak protection.

The fix is fewer prompts, not more. Auto-approve the work you can undo locally with git, and put hard stops in front of actions that leave your machine or destroy state.

## Split local work from external impact

Put this boundary in writing inside your global agent rules and match your tool permissions to it:

| Category | Examples | Policy |
|---|---|---|
| Reversible local work | Read files, edit files inside task scope, run tests/linters, local commits on a branch, create worktrees | Auto-approve |
| Destructive local commands | `rm -rf` on root/home/parent dirs, `git reset --hard`, `git clean -fdx`, deleting files outside scope | Hard block or explicit approval |
| External and irreversible actions | Sending emails or social posts, payments, force pushes, production deploys, creating public repos, access changes | Always require explicit approval |

When an agent only interrupts you for the bottom two rows, you actually read the prompt when it appears.

```text
Agent proposes command
         |
         v
+-------------------------+
|   Pre-run shell guard   |---- matches destructive rule ----> BLOCKED (never runs)
|         (dcg)           |
+------------+------------+
             | safe pattern
             v
+-------------------------+
| External / irreversible |---- yes (send, pay, deploy, -----> STOP & ASK HUMAN
|        action?          |          force push, public)
+------------+------------+
             | no (local & reversible)
             v
+-------------------------+
|  Run inside task        |
|  git worktree           |
+-------------------------+
```

## Put a hard wall in front of the shell

Never rely on prompt text like "be careful with `rm`" to protect your machine. A tired model or a mangled shell expansion will ignore polite advice. Put a deterministic hook in front of execution instead.

I use [Destructive Command Guard (`dcg`)](https://github.com/Dicklesworthstone/destructive_command_guard), an open-source Rust binary that inspects every shell command before it runs. One binary covers Claude Code, Codex, Gemini CLI, Copilot CLI, and Cursor. Safe commands pass straight through; known-dangerous patterns like recursive deletes on root or home paths and hard git resets get stopped cold.

When `dcg` catches a bad command, execution halts before the shell touches disk:

```text
BLOCKED by dcg

Reason: rm -rf on root or home paths is EXTREMELY DANGEROUS.
        This command will NOT be executed.

Rule: core.filesystem:rm-rf-root-home
```

After installing the hook, verify that it is wired properly:

```bash
dcg doctor
```

You want to see hook wiring OK and all checks passing.

I pair `dcg` with a lightweight friction log I call `papercut`. Whenever tooling trips an agent up (a broken doc path, a missing CLI binary, a permission error), the agent appends one timestamped line to a local log file and stays on the main task. Without a friction log, agents either work around dead ends silently so the same bug taxes every future session, or abandon your real task to rewrite your dotfiles. Weekly triage groups the repeats, fixes the underlying tool once, and deletes the resolved lines.

## Secret hygiene: verify existence, never print values

Coding agents love verbose debugging. If a command echoes an API token to inspect why an auth call failed, that secret lands in terminal scrollback, agent context, and saved session transcripts.

Three rules keep keys out of logs:

1. **Store secrets in environment variables or a secrets manager CLI**, never hardcoded in scripts or markdown notes.
2. **Check presence without printing the value.** Tell agents to test whether a variable is set instead of echoing it.
3. **Block secret files before the first commit.** Every new repo gets a `.gitignore` covering `.env*`, `.dev.vars*`, and private keys on day one.

```bash
# Never do this: leaks the key into agent context and session logs
echo "$OPENAI_API_KEY"

# Do this instead: confirm the variable exists without showing its value
test -n "${OPENAI_API_KEY:-}" && echo "OPENAI_API_KEY=set" || echo "OPENAI_API_KEY=missing"
```

## Isolate tasks with git worktrees

Running two agents in the same working directory causes silent collisions. Agent A stages a half-finished refactor while Agent B runs a formatter or resets a file it thinks is unrelated.

Git worktrees solve this with zero heavy containers. Each agent gets its own directory and branch backed by the same `.git` history. Your main checkout stays clean, and if an experiment goes sideways, you drop the worktree in one command.

```bash
# Spin up an isolated directory and branch for one task
git worktree add ../site-auth-fix -b fix/auth-timeout

# Point your coding agent at ../site-auth-fix
# Review the diff or open a PR from that branch when finished

# Clean up once merged or discarded
git worktree remove ../site-auth-fix
```

If you run parallel agents in a multi-agent desktop app like T3 Code, enable per-task worktrees by default so parallel edits never collide.

## What changed in December 2026

Between July and December 2026, coding agents moved from single-file edits to installing community skills, driving browsers, and running multi-model review loops. Three new failure modes showed up in daily work, so I added three controls to my baseline setup.

### 1. Vet every third-party skill before installing

Community agent skills are not passive documentation. They contain instruction files and helper scripts that steer your agent with your local shell permissions. Copying an unvetted skill repo straight into `~/.claude/skills` or `~/.agents/skills` is the agent equivalent of piping an unknown URL straight to `bash`.

I now run every external skill install and update through a private pre-install scanner on the target machine before anything lands in `~/.claude/skills` or `~/.agents/skills`. The scanner inspects every file in the skill directory for hidden shell installers, secret reads, and outbound exfiltration commands before copying anything onto disk.

If a check fails or the source is unsupported, the install aborts and leaves the machine untouched. Even without an automated scanner, enforce the same rule by hand: inspect the skill files first and never run a raw installer or manual setup command supplied by an untrusted skill.

### 2. Force headless APIs and CLIs before GUI automation

Agents given desktop access default to clicking through web dashboards and GUI apps even when a clean CLI exists. GUI clicking is brittle, slow, and hijacks your active browser window while you are working.

My current setup enforces a strict order:

- **Route 0 (mandatory first choice):** Official CLIs, APIs, and MCP servers (`gh`, `wrangler`, Notion API, `curl`, headless renders like `blender --background`).
- **Background browser isolation:** When a web workflow has no API, run it in a dedicated isolated browser profile in the background. Never touch your personal browser tabs.
- **No raw GUI hacks:** Ban `osascript` window activation, `open -a`, and ad-hoc click scripts. Foreground window control requires explicit approval for that specific step.

### 3. Cap automated review and handoff loops

Once you wire cross-model code review (for example, Claude Opus 5.6 writing code and GPT-6.2 Sol reviewing it), an uncapped automation loop can bounce nitpicks back and forth indefinitely and burn tokens without improving the build.

I put a hard ceiling in my global rules:

- Run **one** independent cross-model review per completed milestone, never on every small commit.
- Run a **second** review only if the first review changed code.
- Stop and ask the human before a **third** review or a **fifth** agent handoff on the same piece of work.

Safety is not about making agents timid. Give them a hard shell wall, isolated worktrees, scanned skills, and a clear line between local work and outside impact, then get out of their way so they can ship.

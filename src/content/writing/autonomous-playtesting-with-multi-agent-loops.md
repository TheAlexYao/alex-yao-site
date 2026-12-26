---
title: Autonomous Playtesting with Multi-Agent Loops
description: Separating building from playing and critiquing so agents catch live gameplay glitches before you ship.
date: 2026-12-22
kind: study-note
section: posts
tags: [agents, ai-games]
diagram: loop
---

Separating the agent that builds a game from the agent that plays and critiques it catches live gameplay bugs that single-chat coding loops miss.

When one session writes the code, takes one static title-screen screenshot, and declares the feature done, it is biased toward confirming its own diff. Real game defects hide behind movement, timing, and state transitions: a pickup stuck inside a collider, a phone button clipped behind a top bar, or an attack animation finishing out of sync with its hitbox.

## The four-stage multi-agent playtest loop

```text
  +----------------+      +------------------+      +-----------------+
  | 1. PLAY AGENT  | ---> | 2. FRESH CRITIC  | ---> | 3. PATCH AGENT  |
  | Drives live    |      | Different model  |      | Isolated git    |
  | build & records|      | family; inspects |      | branch; fixes   |
  | frames + logs  |      | frames & repros  |      | worst faults    |
  +----------------+      +------------------+      +-----------------+
          ^                                                  |
          |                 4. HUMAN DIRECTOR                |
          +------- Reviews before/after & approves ----------+
```

Here is how we split those four roles across our studio workflow:

### 1. The Play Agent drives real inputs

Instead of guessing from source files, the play agent opens the running build, sends live movement and action inputs, watches console logs, and captures frames along the run.

During a December 17 live build session with our [Agent-J+](https://agent-j-plus.com) community, we ran a hands-free check on *French Theft Auto* where the agent navigated the level without anyone touching the keyboard, tried to collect a pickup, and hit a live movement glitch on screen. Catching a bug during real input gives the team concrete frames and logs to debug instead of a vague "movement feels weird."

### 2. A fresh cross-family critic inspects the frames

Visual self-review is already a strong baseline. [wood (@woodxbt)'s Astra 6.3 world-building course](https://x.com/woodxbt/status/2132507125611893195) uses contact sheets of rendered frames so the model inspects its own lighting, framing, and geometry before calling a 3D scene done.

We push that one step further: the model family that wrote the code never runs the final critique. We hand the captured screenshots, contact sheets, and logs to a fresh read-only session from a different model family with one job: return a ranked list of faults, worst first, explaining how a real player hits each one.

For visual polish passes, pairing the critic with cross-field reference search like [@Ibelick's `find-references` skill](https://x.com/Ibelick/status/2134969349278404856) helps the next build aim at a real aesthetic benchmark instead of making generic tweaks.

### 3. The Patch Agent works in an isolated branch

Once the critic ranks the top faults, a coding agent fixes them inside an isolated git worktree, runs the build and checks once, and returns before-and-after captures.

Isolated worktrees let you run parallel tracks without merge collisions: one agent fixing mobile HUD geometry, another tuning physics, and another testing open-source 3D tooling from catalogs like [Elessar's 20-repo 3D list for Codex](https://x.com/elessarxi/status/2134564781247934936).

### 4. The Human Director owns taste and release approval

Agents never deploy live, spend ad budget, or decide whether a game feels good. Every loop ends with a short visual diff for the human director:
- What broke in the live run?
- What changed in the patch?
- Does the updated build actually feel better in your hands?

## Two rules that keep multi-agent loops clean

Parallel agents fail fast without strict boundaries:

1. **Cap review passes.** Run one independent review per milestone, and a second only if the first changed the build. Endless critic ping-pong burns tokens and adds code bloat.
2. **Keep explicit owner direction above activity logs.** Automated worklogs will happily keep polishing a prototype you decided to park unless current human decisions always override recent commit history.

The agent prompts, review caps, and scope rules for this loop are going into the [AI Game Studio Setup](/store/ai-game-studio-setup/).

Running parallel agents across playtesting, critique, and patching clears out the mechanical bug hunt so your time stays focused on whether the game is worth playing. No agent can answer that one for you. Live players can, which is [why we test on Roblox instead of counting likes on X](/posts/why-roblox-beats-x-for-testing-ai-games/).

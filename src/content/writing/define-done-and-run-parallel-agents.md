---
title: Define Done, Then Run Parallel Agents and Fresh Critics
description: Why multi-agent workflows fall apart without a crisp finish line, how to split work across isolated branches, and how cross-model reviews catch bugs before you ship.
date: 2026-08-13
updated: 2026-12-24
kind: guide
section: guides
tags: [agents, ai]
diagram: loop
relatedProduct: ai-game-studio-setup
---

Running 3 to 5 agents at once does not fix a vague prompt. It multiplies the mess.

When a single agent guesses what "good" means, you waste five minutes re-prompting. When five agents guess in parallel, they overwrite each other's files, drift in different directions, and burn through your weekly quota before you realize none of them hit the mark.

Without a crisp finish line and clear lane boundaries, parallel runs multiply the worst habits of single-agent sessions: workers duplicate files, contradict each other's edits, burn roughly N times the tokens, and leave you debugging a tangled merge that takes longer than doing the job in one thread.

Parallel agents buy time and traceable output, never cheaper tokens. Every multi-agent build I run follows three rules: write a binary done-contract first, isolate parallel lanes with strict file ownership, and send the finished output to a fresh critic from a different model family.

## 1. Write the done-contract before anyone starts

Most re-prompt loops happen because the finish line stays in your head. Ask an agent to "write a clean landing page" or "improve this module," and you remain the only quality check. An agent cannot verify work against a bar you never wrote down.

Before any non-trivial job, I write a four-part done-contract:

1. **What ships:** The deliverable, path, and user.
2. **What gets judged:** Three to five binary, observable checks. Translate adjectives like "professional" or "simple" into hard rules ("no paragraph over 4 lines," "every number cites a source," "zero console errors").
3. **How to prove it:** The exact test command, preview build, or screenshot check required before reporting back.
4. **What to leave alone:** Protected files, out-of-scope systems, and an exit rule so a failing loop stops instead of thrashing.

Run every criterion through four checks before sending the brief:

| Check | Question | Passes | Fails |
|---|---|---|---|
| **Checkable** | Verifiable without taste debate? | Under 150 words | Punchy |
| **Binary** | Strict pass or fail? | Every claim cites a URL | Well-researched |
| **External** | Written in the prompt? | Uses the 4-section format | Matches our usual style |
| **Bounded** | Has a stop rule? | Stop after 3 consecutive fails | Keep refining |

### Copy-paste done-contract prompt

```text
Task: [exact deliverable and target user].

Done means:
1. [observable check, e.g. all tests in tests/billing/ pass]
2. [observable check, e.g. mobile layout at 390px has zero overflow]
3. [observable check, e.g. every claim includes a source URL and date]

Proof: Run [exact command or capture step] and return the raw result.
Leave alone: Do not touch [protected files or systems]. Do not deploy, push to main, send messages, or spend money.
Stop rule: Work until every line passes and return a pass/fail scorecard. If a check fails 3 times in a row or two rules conflict, stop and report the blocker.
```

When your standard starts as a feeling ("sharp," "executive-ready"), have the agent turn that adjective into 3 to 5 pass/fail checks first, approve the list, and then start the build.

The "leave alone" line gets shorter once your standing limits live in a rules file every agent reads first. The [Personal Agent OS Setup](/store/personal-agent-os-setup/) will include my `rules.md` template and the 5-level permission ladder behind it.

## 2. Split work so parallel agents never collide

Treat every subagent as an amnesiac intern at a clean desk. It knows zero history from your main thread and sees only its brief. That isolation keeps forty messy searches or noisy build logs off your main context.

Run a 30-second gate before fanning out. Three yeses means split the work; any no means stay in one chat:

1. **Independent:** Zero pieces depend on another piece's output, and zero agents touch the same file.
2. **Sealed brief:** Each worker gets its own objective, output format, sources, and explicit lane boundaries.
3. **Worth the cost:** One agent would take 30+ minutes, and you accept burning roughly N times the usage for N helpers.

```text
            +-------------------------------+
            | ORCHESTRATOR (Done-contract)  |
            +---------------+---------------+
                            |
        +-------------------+-------------------+
        v                   v                   v
  [Worker A]          [Worker B]          [Worker C]
  Worktree A          Worktree B          Worktree C
  src/ui/             src/api/            docs/
        |                   |                   |
        +-------------------+-------------------+
                            v
            +-------------------------------+
            | MERGE + FRESH CRITIC          |
            | Different model family        |
            +---------------+---------------+
                            v
            +-------------------------------+
            | HUMAN DIRECTOR (Approves)     |
            +-------------------------------+
```

For codebases, enforce separation with **git worktrees** and **strict file ownership**. Worker A owns `src/ui/` on its own branch; Worker B owns `src/api/` in a separate worktree. Two agents never edit the same file.

### Copy-paste sealed worker brief

```text
You are an isolated worker with zero prior context. Work only from this brief.

OBJECTIVE: [3 to 5 questions or exact module changes].
OWNED LANE: [exact folder or source scope you own].
OUTPUT FORMAT: [file diff, table, or report schema].
BOUNDARIES:
- Do NOT touch [paths owned by other workers].
- Flag conflicting data instead of picking a winner; mark single-sourced claims "unverified."
```

At merge time, enforce three rules: keep every source attached, surface contradictions for human review instead of smoothing them over, and forbid the merge step from adding unrequested refactors or research.

## 3. Run fresh cross-family critics

Same-thread self-grading fails reliably. Once a model produces a draft or patch, it anchors on its own choices and softens its critique into polite 4s and 5s instead of catching structural flaws.

Opening a fresh tab helps, and switching model families helps more. A reviewer from another lab has zero loyalty to the diff or prose and catches blind spots the author missed. Hand the committed diff, screenshots, or draft to a fresh read-only session:

```text
Review the attached [git diff / screenshots / draft] written by another model.
You are read-only with zero loyalty to the author.

1. Return a ranked list of real faults, worst first.
2. For each fault, state how a real user hits it (exact steps, screen, or input).
3. Skip style nitpicks that do not break behavior or clarity.
4. For rubric scoring (1 to 5), score 2 or below for anything generic or unverified.
```

**Treat every finding as input, never an order.** Reviewer models love adding defensive boilerplate and speculative tests. Verify each objection against real behavior, fix what holds up, and drop the rest.

## Updated for December 2026

Running this system daily across apps and games exposed two leaks: endless critic ping-pong and forcing one model into every role.

### 1. Cap reviews and handoffs

Without a ceiling, a builder and critic trade patches until code bloats and rate limits burn out.

- Run **one independent review per completed milestone**, never on every small commit.
- Run a **second review** only if the first pass changed the output.
- Stop and check in with a human before a **third review** or a **fifth handoff** (**max 2 reviews, 4 handoffs** per task).

### 2. Separate model roles by strength

| Role | Default model & effort | Lane |
|---|---|---|
| **Everyday code & architecture** | Claude Opus 5.6 (`high`) | Merge-ready code, architecture, and standard UI. |
| **UI taste & final polish** | Claude Fable 5.2 (`medium` / `high`) | Creative direction, animation feel, polish, and cutting bloat. |
| **Independent code review** | GPT-6.2 Sol (`high` / `xhigh`) | Cross-family diff review and parallel sweeps for Claude code. |
| **Visual, 3D & hard debugging** | GPT-6.3 Astra (`high` / `xhigh`) | Visual/layout audits, 3D, computer use, unfamiliar repos. Never below `high`. |
| **Writing & orchestration** | Gemini 4 Neon (`high`) | Human-voice writing, shared `SPEC.md` contracts, audio/video review. |

The pattern stays simple whether you run two agents or five: write a binary done-contract, isolate file ownership, cap cross-family reviews at two passes, and keep final taste and release approval human.

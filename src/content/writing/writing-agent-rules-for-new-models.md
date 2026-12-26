---
title: Writing Agent Rules That Do Not Break New Models
description: Old prompt boilerplate pins newer models to weaker defaults. How to audit your CLAUDE.md and AGENTS.md files so Fable 5.2, Opus 5.6, and GPT-6.3 Astra finish real work.
date: 2026-11-12
updated: 2026-12-24
kind: guide
section: guides
tags: [agents, ai]
diagram: workspace
relatedProduct: personal-agent-os-setup
---

When a stronger model ships, your old `CLAUDE.md` and `AGENTS.md` files often make it perform worse than a blank session. Newer models follow written instructions far more strictly than older ones. Every workaround, word-count cap, and defensive warning you pasted into your rules six months ago now fires on every turn and pins Fable 5.2, Opus 5.6, and GPT-6.3 Astra to weaker habits.

Both Anthropic and OpenAI flagged this directly in their late-2026 guidance. Anthropic's Fable 5.2 prompting guide tells teams to review system prompts, skills, and memory files carried over from earlier releases. OpenAI's GPT-6 prompt guidance says the same thing: audit skills and accessible files for stale instructions that steer model behavior in the wrong direction.

## Why old rules hurt newer models

An instruction file is not harmless history. Everything loaded at session start competes for attention and overrides the model's newer default judgment. Four patterns cause most of the damage:

| Old rule pattern | What happens on newer models | Clean replacement |
|---|---|---|
| Unqualified `"never"` rules (`"never delete files"`) | Treated as absolute. The agent refuses to clean up its own temporary scratch files. | State the scope and condition (`"ask before deleting files outside task scope"`). |
| Piled-up caution notes in memory | Warnings written for old bugs compound, making the agent pause and ask permission on routine local work. | Delete any warning whose original bug or tool constraint is gone. |
| Rigid style and length caps (`"max 20 words per sentence"`) | Followed mechanically, producing choppy writing and awkward formatting. | Keep concrete voice rules and drop artificial word-count ceilings. |
| `"Think less"` prompt hacks (`"answer directly without deliberating"`) | No longer disables extended reasoning and creates conflicting priorities. | Control reasoning depth with model effort settings (`medium` vs `high`). |

Bloated memory compounds this problem. In November 2026, Anthropic published [research on agent memory](https://www.anthropic.com/research/components-of-agent-memory) noting two failure modes I have hit firsthand: an incorrect note loaded at startup gets carried into every session, and unchecked memory wikis bloat fast (one tested wiki grew to 1.77x the size of its source material while abstracting nothing).

Effort settings matter here too. When Anthropic shipped Claude Fable 5.2 on November 9, 2026, `medium` became the default in Claude apps and Claude Code, with most of the quality jump coming from `high`. On the OpenAI side, harnesses often default GPT-6.3 Astra below `high`, where it cuts corners on complex builds. Set explicit effort levels in config instead of trying to prompt-hack reasoning depth.

## The 4-step rule-file audit

Run this audit whenever you upgrade a primary model or notice an agent acting oddly cautious. Change one group of rules at a time and test on a real task.

### 1. Keep hard safety boundaries

Never delete real guardrails during a cleanup. Rules that gate irreversible external actions (sending messages, payments, force pushes, production deploys, creating public repos, printing secrets) belong in your always-on rules. Keep them short, explicit, and unconditional.

### 2. Keep verifiable done conditions

Replace vague quality slogans ("write clean, maintainable code") with concrete checks the agent can execute:

- Run the test suite for what changed before claiming a fix works.
- Prove bug fixes with a real before-and-after reproduction, not "it compiles."
- For live pages, apps, or interactive builds, run one real end-to-end pass the way a user meets it.

### 3. Delete obsolete workarounds

Read every line of your global and repo instruction files and ask one question: *would the current model still fail without this sentence?* If you wrote a rule to stop a 2025 model from forgetting imports, hallucinating a flag, or looping on `grep`, cut it. Also check for old delegation rules: telling Fable 5.2 to spawn subagents eagerly can trigger far more parallel subagents than a small task needs, spiking session cost.

### 4. Move long procedures out of startup files into on-demand skills

Startup files (`CLAUDE.md`, `AGENTS.md`) load on every turn. Treat them as a routing table, not a manual. Keep pointers in startup files and move 100-line deployment steps, release checklists, and formatting guides into dedicated skill or workflow files that load only when a task matches them.

Here is the audit prompt I use to inspect my own files before editing anything. In Claude Code, run `/memory` first to see every instruction file currently loading.

```text
Read these instruction files: [list your CLAUDE.md, AGENTS.md, and global rule paths].
Do not edit anything yet.

List every rule that:
1. Uses "never" or "always" without a clear scope or reason.
2. Requires human approval for a routine, reversible local step.
3. Warns about a model quirk or tool bug that may no longer exist.
4. Tells the model to think less, cap sentence length, or spawn subagents by default.
5. Contains a multi-step procedure that belongs in an on-demand skill instead of startup memory.

For each item, quote the exact line, state why it hurts newer models,
and recommend delete, rewrite, or move to a skill. Wait for my approval.
```

## Stop agents from quitting early

Even with clean rules, newer models still hit one frustrating habit on multi-step jobs: they finish step one, write a neat summary of steps two through five, and stop to ask, "Want me to continue?"

Both vendors address this explicitly. OpenAI's [GPT-6 prompt guidance](https://developers.openai.com/api/docs/guides/prompt-guidance) instructs agents to finish all work that is already authorized before asking clarifying questions. Anthropic's [Fable 5.2 prompting guide](https://platform.claude.com/docs/en/build-with-claude/prompt-engineering/prompting-claude-fable-5-2) publishes a "Finishing work" block; in Anthropic's testing at medium effort, a version of that text cut unfinished sessions by about half while increasing output tokens by roughly 30% (though sessions that list remaining work and pause still occur occasionally).

Add a concise persistence block to your rules, paired with your safety boundary so persistence never overrides approval gates:

```markdown
## Finish authorized work

- Finish every part of the task that is already authorized before asking a question.
- Carry on with work that does not depend on an open decision.
- If the next step is part of the job, reversible, and costs nothing, do it and report the result. Do not end with "Want me to proceed?"
- Stop only for hard safety boundaries (external sends, payments, deploys, destructive deletes) or a choice that changes what gets built.
```

## What changed in December 2026

By December 2026, I stopped running one coding agent in isolation. On any given day, a project moves across Claude Code (Opus 5.6 at `high` for merge-ready code, Fable 5.2 at `medium` or `high` for planning and visual polish), Codex (GPT-6.2 Sol at `high`/`xhigh` for cross-model code reviews, GPT-6.3 Astra at `high`/`xhigh` for debugging and visual checks), and Gemini (Gemini 4 Neon at `high` for writing, orchestration, and specialized builds).

Maintaining three separate rulebooks across those tools guaranteed drift. I rebuilt the layout around one shared operating layer:

```text
  ~/.claude/CLAUDE.md     ~/.codex/AGENTS.md     Gemini global rules
     (short pointers)        (short pointers)       (short pointers)
            \                       |                      /
             \                      |                     /
              v                     v                    v
        +------------------------------------------------------+
        |  Shared operating layer (single source of truth)     |
        |  - rules.md            (hard approval boundaries)    |
        |  - working-defaults.md (finish work, test, critique) |
        |  - models-roster.md    (model + effort routing)      |
        +--------------------------+---------------------------+
                                   |
                         loaded only when needed
                                   v
        +------------------------------------------------------+
        |  On-demand skills & workflows                        |
        |  (release checklists, UI review, audio, deploys)     |
        +------------------------------------------------------+
```

Three changes made the biggest difference:

1. **One shared `working-defaults.md` across every harness.** Instead of duplicating execution habits in `CLAUDE.md` and `AGENTS.md`, both files point to one `working-defaults.md`. It defines how to turn a short message into a finished deliverable, when to keep going without asking, how much to test (run tests for what changed once, skip redundant benchmarks), and when to pass user-facing output to a fresh critic from a different model family. The game version of that critic step, with prompt templates for Claude Code, Codex, and Gemini, is part of the [AI Game Studio Setup](/store/ai-game-studio-setup/).
2. **One `models-roster.md` for model and effort routing.** Hardcoding model names inside repo prompts goes stale every six weeks. Keeping model assignments and explicit effort rules (requiring `high` or `xhigh` for GPT-6.3 Astra, banning `max` reasoning) in one file lets every agent pick up upgrades like Opus 5.6 in one edit.
3. **Rule hygiene on every model release.** Whenever a frontier model releases, run the audit prompt above and cut obsolete scaffolding. Shorter, sharper rules let new models use the intelligence you are paying for.

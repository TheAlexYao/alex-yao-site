---
title: "GPT-6.3 Astra and Skydive on Mac: A Practical Reference"
description: Shortcuts, usage math, native audio and video audit prompts, and when to reach for headless CLI tools instead of desktop computer control.
date: 2026-12-17
updated: 2026-12-24
kind: guide
section: guides
tags: [ai, agents]
diagram: pipeline
relatedProduct: personal-agent-os-setup
---

OpenAI shipped two separate releases in one week in December 2026, and most people mix them up. Knowing which tool actually runs under the hood saves hours of bad prompts and prevents surprise quota burn.

- **GPT-6.3 Astra** (released Dec 11, 2026) is OpenAI's flagship model for deep technical work, native audio and video inspection without a transcript step, visual and 3D checks, and persistent autonomous runs up to 24 hours.
- **Skydive** (released Dec 14, 2026) is real-time voice-and-text Mac desktop control inside the ChatGPT desktop app, powered by **GPT-6.1 Terra** (not Astra).

| Tool | Shipped | Underlying model | Best job | Where it runs |
|---|---|---|---|---|
| **GPT-6.3 Astra** | Dec 11, 2026 | `gpt-6.3-astra` | Native audio/video audits, hard debugging, visual QA, 24h runs | ChatGPT, Codex, API |
| **Skydive** | Dec 14, 2026 | `gpt-6.1-terra` | Real-time Mac screen control, voice steering, GUI walkthroughs | ChatGPT Mac app |

## 1. Skydive quick reference on Mac

**Requirements:** macOS 26 or later and the latest ChatGPT desktop app for Mac. Windows is not supported yet; upgrading a plan on Windows will not grant access.

**Eligible plans:** Pro 100, Pro 200, Pro 500 (outside the EEA, UK, and Switzerland), or ChatGPT Business Premium (global). Not included in Plus or Business Standard.

### Shortcuts and controls

- `Control + Space`: Open or minimize Skydive (remap in Settings > Keyboard shortcuts).
- `Command + D`: Toggle between Voice and Typing while active.
- `Esc` twice (within 1 second): Stop the current task. If your cursor is inside the text box, click **Stop** instead so you keep your draft.
- **Mute mic:** Expand the text field and click the microphone icon while typing.
- **Quit completely:** Clicking `X` only minimizes. Right-click the Skydive Dock icon and choose **Quit**.

### Starter safety instructions

Paste guardrails into **ChatGPT app > Skydive settings > Custom instructions** before letting Skydive touch real apps:

```text
Use [your browser, e.g. Chrome or Dia] for web tasks and [Apple Mail / Gmail] for email.
Never send an email, Slack message, or form submission without asking me first.
Never delete files or change billing settings without asking me first.
When I ask "how do I", draw on the screen and explain instead of clicking for me.
```

### Three safe voice prompts to test first

1. **Learn an app without losing control:** "Do not click anything yet. Circle where I change [setting or tool] and tell me in one sentence what it does."
2. **Run step one, then steer live:** "Open [app], find [item], and [first step]. Stop before saving." While watching: "Keep the chart, and move the legend to the right."
3. **Clean up a GUI-only workflow:** "Read the three requests in this email, then update the matching rows in this spreadsheet. Highlight anything unclear in yellow instead of guessing."

## 2. Skydive usage math (watch the meter)

Skydive draws from the **same included usage pool** as ChatGPT Work and Codex. Two details catch people off guard:

1. **Background mic listening counts even while you are silent.** Minimizing Skydive with `X` leaves the meter ticking. Always quit from the Dock when a task ends.
2. **Fastest mode burns quota almost ten times faster** than Default mode.

| Plan | Model speed | Max Skydive hrs/week (if 100% of pool) |
|---|---|---|
| Pro 100 | Default | 5 hours |
| Pro 200 | Default | 10 hours |
| Pro 500 | Default | 25 hours |
| Pro 500 | Fastest (up to 300 clicks/min) | 2.7 hours |
| Business Premium | Default | 5 hours |

Key meter numbers to remember:

- **Paid credit overage:** 50 credits/min on Default (250 credits for 5 minutes) versus 500 credits/min on Fastest (2,500 credits for 5 minutes).
- **Auto-pause safeguard:** Skydive pauses and asks to confirm the first time you hit **50%** of your 5-hour or weekly allowance.
- **Separate cursor speed from model speed:** You can adjust **Action speed** (`Deliberate`, `Balanced`, `Fast`) independently from **Model speed**. Keep Model speed on Default and drop Action speed to `Deliberate` while learning a workflow so you can follow every click without torching credits.

## 3. GPT-6.3 Astra prompt upgrades

OpenAI's official December 2026 rule for GPT-6.3 Astra reverses old prompting habits: **strip out broad formatting rules, generic coding style lectures, and boilerplate design instructions one at a time.** Padding pins Astra to weaker defaults. Keep the outcome, real constraints, and a verifiable check.

One setting matters as much as the prompt: **never run GPT-6.3 Astra below `high` reasoning.** Provider defaults often sit at `medium`, where the model cuts corners. Set effort explicitly to `high` or `xhigh` for debugging and visual audits, or `persistent` in Codex for uninterrupted long runs.

### Template A: Native audio or video audit (no transcript needed)

GPT-6.3 Astra inspects raw audio and video directly, so tone drops, cross-talk, and screen-versus-narration mismatches survive intact:

```text
Listen to / watch the attached [call recording / screen recording].
Do not summarize the whole file.
1. List the exact timestamps where [the customer's tone drops / someone talks over the other person / the narration does not match what is on screen].
2. Quote what happened in 1 sentence per timestamp.
3. Give me the top 2 fixes to make next time.
```

### Template B: Persistent mode starter (Codex `∞` or API up to 24h)

Long runs drift when nobody checks early output. Force a working checkpoint upfront:

```text
Goal: [exact result you want and who it is for].
Starting point: [path, folder, or repo].
Constraints:
- Do not change [protected files, styles, or systems].
- Do not send messages, deploy, or spend money.
- If a check fails, try another approach within scope. If blocked, finish unblocked parts and report the blocker.
Check / done bar: [exact test command, preview URL, or visual check].
Early checkpoint: Show a working preview or screenshot as soon as the first version runs so I can steer before you refine it.
```

## 4. Updated for December 2026: When to skip desktop clicking completely

Skydive earns its keep on legacy Mac apps, quick GUI tutorials ("circle where this setting lives"), and messy one-off cleanup with no API. For repeatable daily work, though, clicking pixels on your live desktop is the last resort: it steals focus, breaks when dialogs move, and drains the same usage pool you need for Codex.

I route every Mac task down a three-rung ladder and stop at the lowest rung that works:

```text
  RUNG 0: HEADLESS CLI / API / MCP (Default)
  gh, wrangler, Slack/Notion APIs, MCP mail/calendar,
  blender --background, curl, headless test runners
                         |
                         v (Only if no CLI/API/MCP exists)
  RUNG 1: ISOLATED BACKGROUND BROWSER (CDP)
  Dedicated background profile; active tabs stay untouched
                         |
                         v (Only for native-GUI apps or coaching)
  RUNG 2: LIVE DESKTOP CONTROL (Skydive / Terra)
  Deliberate cursor speed, watch the meter, Quit from Dock
```

- **Start headless:** Use `gh` for GitHub, `wrangler` for Cloudflare, official APIs or webhooks for Slack and Discord, MCP connectors for email and calendar, and `blender --background --python` for 3D scripts. Never pay Skydive quota to click a web dashboard that has a CLI.
- **Use an isolated browser second:** For logged-in web tools with no API, automate a dedicated background browser profile over Chrome DevTools Protocol (CDP) so your personal tabs stay clean.
- **Keep Skydive for true desktop jobs:** Use it for scriptless Mac apps, visual coaching, or one-off chores faster to voice-steer once than to automate.

Test both this week: drop one real call or screen recording into GPT-6.3 Astra with Template A, then time a single ten-minute Skydive chore on Default speed and quit it from the Dock afterward. Comparing both outputs and meters side by side shows fast which work belongs to headless tools, which belongs to Astra, and which actually needs a cursor.

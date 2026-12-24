---
title: Games Are the Hardest Multimedia Benchmark in AI
description: Why sound design, physics, art direction, and feel expose weak models faster than coding evals.
date: 2026-12-22
kind: essay
section: posts
tags: [ai-games, agents]
diagram: benchmark
featured: true
relatedProduct: ai-game-studio-setup
---

Working code is only the floor of a good game. You can ask a frontier model to write TypeScript or Luau that compiles on the first try, passes every unit test, and still feels lifeless ten seconds after you pick up the controller.

That gap makes games the hardest real-world stress test for frontier models. Standard coding benchmarks check whether a function passes a test suite. A playable game forces a model to coordinate physics, camera math, visual hierarchy, audio timing, animation, and player psychology in the same loop, and then survive contact with a human who closes the tab if the first thirty seconds fall flat.

## Why coding benchmarks stop too early

In a typical web app, average timing and plain visual polish still ship. If a dashboard button responds in 120ms with no sound effect, nobody quits.

In a game, every layer compounds on every other layer:

```text
+------------------------------------------------------------+
|  5. Core Loop & Feel   (Does a stranger play a second run?)|
+------------------------------------------------------------+
|  4. Audio & Timing     (Hitstop, SFX cues, rhythm, impact) |
+------------------------------------------------------------+
|  3. Art & UI Direction (Readable silhouettes, console HUD) |
+------------------------------------------------------------+
|  2. Physics & Controls (Input latency, hitboxes, camera)   |
+------------------------------------------------------------+
|  1. Working Code       (Compiles, passes tests, runs)      |
+------------------------------------------------------------+
         ^ Standard coding benchmarks stop here
```

Building across [Aineko Games](https://aineko.cat) ([Ricochet Arena](https://www.spawn.co/@ainekogames/ricochet-arena), [French Theft Auto](https://fta.aineko.cat)) and [Glass Rocket](https://glassrocketgames.com) on Roblox made this impossible to ignore. Even when coding agents write all the production code, a game only clicks once sound design, visuals, physics, controls, and the core loop agree at the same time.

## Where builders are pushing past Layer 1

The strongest builders shipping games with AI are breaking Layers 2 through 5 into concrete engineering inputs instead of prompting "make me a fun game."

- **Code-generated motion layers:** [Kevin Ngo's MIT-licensed Handcraft library](https://github.com/kevintngo/handcraft) (highlighted by [@mervikapps](https://x.com/mervikapps/status/2134337153643528236)) ships 64 right- and left-hand animations at 60 FPS generated in code with Astra 6.3, without mocap or manual keyframing. Because finger motion arrives as a separate overlay with contact timings marking the handoff from animation to game physics, you can layer it over an existing character rig without breaking arm inverse kinematics.
- **Deterministic combat, UI, and player-feedback specs:** Rather than treating game feel as vague polish, builders are encoding dodge lock windows, multi-device mobile UI sweeps, reference catalogs, and player forum reports directly into agent workflows. I collected four of the sharpest December examples in [my notes on game UIs, boss timing, and collaborative design](/posts/notes-on-15000-game-uis-dodge-timings-and-collaborative-design/).

## My 48-hour model stress test

Every time a major model drops, assumptions from three months ago go stale. Instead of relying on leaderboard charts, I test new releases within 48 hours against five concrete game tasks where earlier models needed heavy hand-holding:

| Test | What passes | What fails |
|---|---|---|
| **Diagnose boredom from footage** | Watches a short gameplay clip and names the exact dead seconds, weak hit feedback, or camera issue | Gives generic praise ("nice visual style, consider adding power-ups") |
| **Fix the first 90 seconds** | Tightens onboarding, puts action in front of the player within seconds, and cuts dead tutorial modals | Adds more instructions instead of clearer visual affordances |
| **Ship a console-grade HUD** | Follows real game UI references, clean typography, and zero phone safe-zone collisions | Drops flat HTML cards or overlapping mobile buttons |
| **Sync combat timing** | Telegraph, hitbox window, audio cue, and cover checks agree across runs | Damage registers before the swing lands or clips through walls |
| **Playtest hands-free** | Drives the running build, catches a real glitch, and produces a verified repro | Declares the build done after checking only compilation |

## Turn taste into structured context

Fast agent production makes starting a new prototype cheap, which raises the value of killing weak ideas early and writing down your own craft decisions.

Every time you pick one combat timing, sound cue, or UI reference over another, record three things: what you picked, what you rejected, and whether real players agreed afterward. Feed those verified notes back into every creative agent's context. Models will keep getting faster at Layer 1. The builders who stand out will win on Layers 2 through 5 and put every build in front of real players fast.

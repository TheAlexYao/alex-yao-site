---
title: Notes on 15,000 Game UIs, Dodge Timings, and Collaborative Design
description: Study notes on OpenGame GUI, GAMEFEELINGS, Rain Hollow's Three.js boss timing, RoDesigner's phone HUD sweep, and player-forum design.
date: 2026-12-22
kind: study-note
section: posts
tags: [ai-games, roblox]
diagram: workspace
---

Pull visual references before coding a HUD, test combat moves with deterministic replay scripts, audit Roblox UI on phone viewports, and mine real player complaints before inventing new controls.

Those four lessons come from concrete game-dev tools and experiments shared by builders in December 2026. Here is what each one actually shipped and how it applies to building across [Aineko Games](https://aineko.cat) and [Glass Rocket](https://glassrocketgames.com).

## 1. Feed agents game UI references instead of letting them build web UI (`OpenGame GUI` + `GAMEFEELINGS`)

- **Sources:** [Rishi (@0xRishi)](https://x.com/0xRishi/status/2135016470954271008) on [OpenGame Game UI](https://opengame.io/gui) and [Preston (@metapreston)](https://x.com/metapreston/status/2132962129892475372) on [GAMEFEELINGS](https://www.gamefeelings.net).
- **What shipped:** OpenGame GUI catalogs **15,000+ AI-generated UI reference screens and clips** inspired by 1,500+ released games, accessible through a free, zero-auth HTTP Model Context Protocol (MCP) server (`https://gui.opengame.io/mcp`), JSON API, and CLI. Because the OpenGame screens and clips are model-generated inspirations rather than raw game captures, pairing it with **GAMEFEELINGS** (**300+ games and 900+ real gameplay clips** over a free MCP) covers both cohesive visual direction and real in-engine motion.

Rishi's sharpest point is why most AI-built browser games feel cheap on load: they look like websites instead of console games. Flat text CTAs, static gradients, and silent clicks signal "browser demo" immediately.

**Studio action:** Pull cohesive genre sets from `opengame-gui` and real motion clips from `GAMEFEELINGS` before writing title screens, menus, or HUD layouts. Then turn the picks into exact colors, type, states, and "Avoid" rules an agent can follow. That second half is what the [Taste Library and Screen-First UI System](/store/taste-library-ui-system/) covers.

## 2. Test one boss attack across dodge timing, cover, and contact cues (`Rain Hollow`)

- **Source:** [Meng To (@MengTo)](https://x.com/MengTo/status/2134596906563280927) and his MIT-licensed [Rain Hollow guide & skills](https://github.com/MengTo/Skills#rain-hollow).
- **What shipped:** A Three.js Diablo-inspired dungeon prototype built with Astra 6.3, Tripo3D models, and Muse Video 2 motion studies. Alongside his 60 FPS gameplay clip (where the player rolls past a boss chain throw), the repo includes a deterministic Node replay script (`scripts/replay-rain-hollow.mjs`) using practice geometry to verify the same Keywarden hook throw three ways:

| Replay test case | Result | Shared contact cue |
|---|---|---|
| Stand still | Costs `4` health | Tick `73` |
| Move sideways after `0.38s` lock (39% of `0.98s` windup) | Hook misses and travels full `6.5m` | Tick `73` |
| Drop a prison gate mid-flight | Hook stops dead at `2m` | Tick `73` |

On a multi-headed boss (*Brine Trinity*), lightning, fire, and frost leave three separate mouth origins checked individually against cover instead of firing from one center bounding box.

**Studio action:** Add deterministic single-attack replay checks (telegraph lock, escape window, and cover occlusion) for combat prototypes before scaling up enemy rosters.

## 3. Audit phone HUD geometry before publishing to Roblox (`RoDesigner`)

- **Source:** [@rodesignerai](https://x.com/rodesignerai/status/2134934397765951557), companion metrics post ([source](https://x.com/rodesignerai/status/2135012419558650344)), and the MIT-licensed [RoDesignerAI/roblox-skills](https://github.com/RoDesignerAI/roblox-skills) repository.
- **What shipped:** A 606-line Luau script (`ui_device_check.luau`) that runs a live Roblox Studio Device Simulator sweep across six device viewports, measuring reserved thumb and top-bar zones, 44px touch-target minimums, 14px/12px text floors, notch overlaps, and collisions across `ScreenGui` trees.

Their before-and-after example captures a common Roblox failure mode: the coding agent called the HUD finished, while on a phone screen the `EAT` button sat underneath the quest list. Redesigning the HUD and measuring it with the sweep brought the screen from **49 errors down to 0**. In a separate test game where they updated thumbnails, mobile HUD/icons, and VFX together over one week, they reported peak concurrent users (CCU) climbing from **34 to 134** and play-through climbing from **0.3% to 3.6%**.

```text
Phone Viewport Budget (Roblox Studio):
+--------------------------------------------------+
| [Reserved Top Bar / CoreGui]      [Compact Stat] |
|                                                  |
|               CLEAR PLAYABLE LANE                |
|            (No modal cards or walls)             |
|                                                  |
|  [Thumbstick Zone]              [44px+ Action]   |
+--------------------------------------------------+
```

**Studio action:** Run the 6-device Studio geometry sweep before every Glass Rocket Drop update instead of trusting desktop playtests.

## 4. Mine real player reports before inventing controls (`@seconds_0` + `@Aidan_Wolf`)

- **Sources:** [@seconds_0](https://x.com/seconds_0/status/2135114234543693872) on collaborative game design and [@Aidan_Wolf](https://x.com/Aidan_Wolf/status/2135209254084862165) on porting a Quest WebXR drone shooter to phone controls.
- **What stood out:** Rather than prompting models to invent games from scratch, `@seconds_0` moved to collaborative design, reporting that Gemini Neon read roughly 10,000 forum posts on how touchpad players handled 100 different ARPGs to extract control guidelines.

Aidan Wolf demonstrated another useful angle on input constraints: asking Claude to port his Quest browser drone shooter (*Phone FPS*) to mobile controls and getting Aim and Fire buttons running on a phone. Seeing the same shooter work on a phone sharpens a useful design test for mixed-reality games: can a viewer tell why a mechanic needs the physical room before the score even appears?

**Studio action:** Pull real player friction from Roblox comments, genre forums, and playtest notes into design briefs before deciding which control tweak to prototype next.

References, replay checks, phone sweeps, and player complaints all need a build loop to plug into. Ours has one agent play, a fresh critic rank the faults, and a separate branch fix them. I am packaging it as the [AI Game Studio Setup](/store/ai-game-studio-setup/).

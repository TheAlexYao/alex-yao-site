# Brief: Games Are the Hardest Multimedia Benchmark in AI

- **Slug:** `games-hardest-multimedia-benchmark`
- **Type:** `essay` (`section: posts`)
- **Tags:** `AI + Games`, `Agents`
- **Diagram key:** `benchmark`
- **Status:** Seeded from December 2026 transcripts and X bookmarks (ready for `/blog-note outline`)

## Core Claim

Code is only about 20% of a fun game. Sound design, physics, art direction, pacing, and moment-to-moment feel expose weak models far faster than standard coding benchmarks.

## Who Cares and Why Now

- Frontier lab researchers and model builders looking for real multimodal stress tests beyond SWE-bench.
- Game creators and indie founders figuring out where AI already accelerates production and where human taste still decides everything.

## Verbatim Material (Alex's Own Words)

From `/Users/alexyao/brain/meetings/2026-12-18-alex-yao-and-fwvc.md`:
- **L141:** *"It's multimedia essentially, and you have to essentially be the best in your field. To be the best in the field, right, you have to be good. Like, you have to be at least good at like every single piece of the game, right? Sound design, like visuals, aesthetics, like the actual game loops, gameplay."*
- **L145:** *"Like, you have to know physics, you have to know all these things, right? All these pieces you have to get right. In order for someone to be like, oh, that game is good, right? And that's, that skill cap is so high."*
- **L113:** *"Games are like... literally you can go create a game so fast now that's super high quality. And also I come up with a Roblox game in less than a day, like a few hours, and I can get it in front of millions of people."*

From `/Users/alexyao/hq/context/personal-ai-strategy.md`:
- Cognitive science + musical training (timing, rhythm, feel) + multi-agent production = tightening the loop between creation and real player response.
- The 48-hour model benchmark rule: test every major model drop against real failure modes (diagnosing boredom from gameplay footage, shipping a polished 3D asset from concept, fixing a game's first 90 seconds).

## X Bookmark "Ball Knowledge" References

1. **Collaborative game design from player reports (`@seconds_0`):**
   - Source: `/Users/alexyao/brain/sources/2026-12-21-seconds-0-collaborative-game-design.md`
   - URL: `https://x.com/seconds_0/status/2135114234543693872`
   - Key insight: Moving past "generate a game" into having models read 10,000 player forum posts on touchpad controls across 100 ARPGs to design better moves and workarounds.
2. **Dodgeable boss timing in Three.js (`@MengTo`, Rain Hollow):**
   - Source: `/Users/alexyao/brain/sources/2026-12-20-mengto-rain-hollow.md`
   - URL: `https://x.com/MengTo/status/2134596906563280927`
   - Key insight: One combat attack has to pass three checks together: a player can actually read and dodge it, a closing door blocks the hit, and the animation agrees with the hitbox.
3. **64 code-generated 60fps hand animations (`@mervikapps`, Handcraft):**
   - Source: `/Users/alexyao/brain/sources/2026-12-19-mervikapps-handcraft-64-hand-animations.md`
   - URL: `https://x.com/mervikapps/status/2134337153643528236`
   - Key insight: Procedural 60fps hand and finger animations generated in code without mocap or manual keyframing.
4. **OpenGame Game UI Database (`@0xRishi`):**
   - Source: `/Users/alexyao/brain/sources/2026-12-21-0xrishi-opengame-gui-database.md`
   - URL: `https://x.com/0xRishi/status/2135016470954271008`
   - Key insight: 15,112 screens across 1,574 cohesive sets + 6s clips exposed over an HTTP MCP so agents pull real game UI taste instead of inventing generic SaaS modals.

## Candidate Visual Diagrams

1. **The 5-Layer Game Stack vs. Code Benchmarks:** A clean cobalt-and-cream layered stack showing `Code (passes evals)` at the bottom, and `Physics & Controls -> Art Direction -> Audio & Timing -> Core Loop & Feel` stacked on top where models still break.
2. **The 48-Hour Model Stress Test Loop:** `New Model Drops -> Run 5 Game Failure Modes -> Playtest & Judge Feel -> Keep or Cut`.

## Open Questions for Alex Before Outlining

1. Which single moment from building *Ricochet Arena*, *French Theft Auto*, or *Flood a School!* best shows a model writing "working code" that still felt awful to play until you fixed the timing/sound/art?
2. Do you want to publish your concrete 48-hour model stress-test checklist at the end so other builders can run it?

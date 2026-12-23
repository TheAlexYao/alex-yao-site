# Brief: Study Notes on 15,000 Game UIs, Dodgeable Boss Timings, and Phone HUD Budgets

- **Slug:** `game-ui-boss-timing-bookmark-notes`
- **Type:** `study-note` (`section: posts`)
- **Tags:** `Study Notes`, `AI + Games`, `Roblox`
- **Diagram key:** `benchmark`
- **Status:** Seeded from verified December 2026 X bookmarks (fast first Study Note candidate!)

## Core Claim

Four concrete craft lessons from game builders shipping with AI in December 2026: pull real game UI references instead of prompting from scratch, audit phone HUD geometry across screen sizes, make combat timing agree across animation and hitbox, and use player complaints as design specs.

## Verified Bookmark Sources (All Captured in `~/brain/sources/`)

1. **OpenGame Game UI Database (`@0xRishi`):**
   - File: `/Users/alexyao/brain/sources/2026-12-21-0xrishi-opengame-gui-database.md`
   - URL: `https://x.com/0xRishi/status/2135016470954271008`
   - Facts: 15,112 game UI screens in 1,574 cohesive sets + 6-second clips, zero-auth HTTP MCP, JSON API, and CLI.
   - Studio takeaway: Stop letting coding agents guess HUD layouts; fetch cohesive genre sets first.
2. **Phone HUD Redesign & 6-Device Geometry Sweep (`@rodesignerai`):**
   - File: `/Users/alexyao/brain/sources/2026-12-21-rodesignerai-phone-hud-redesign-and-roblox-skills.md`
   - URL: `https://x.com/rodesignerai/status/2134934397765951557`
   - Facts: MIT-licensed 6-device Roblox Studio UI sweep cutting 49 HUD collisions down to 0, measured reserved-zone budgets, and reported 4x CCU lift.
   - Studio takeaway: Desktop-only playtesting silently kills mobile retention.
3. **Rain Hollow Dodgeable Boss Attack (`@MengTo`):**
   - File: `/Users/alexyao/brain/sources/2026-12-20-mengto-rain-hollow.md`
   - URL: `https://x.com/MengTo/status/2134596906563280927`
   - Facts: Three.js combat design where a single boss hook tests dodge timing, environment occlusion (closing door blocks hit), and animation/hitbox sync.
   - Studio takeaway: Test one attack against physics, animation, and escape timing together before scaling content.
4. **Player Forum Reports as Collaborative Design Input (`@seconds_0`):**
   - File: `/Users/alexyao/brain/sources/2026-12-21-seconds-0-collaborative-game-design.md`
   - URL: `https://x.com/seconds_0/status/2135114234543693872`
   - Facts: Feeding 10,000 forum posts about touchpad ARPG controls into an LLM to turn real player workarounds into control guidelines.
   - Studio takeaway: Models are much stronger as collaborative player-research synthesis partners than blind game inventors.
5. **Bonus cross-device note (`@Aidan_Wolf`):**
   - File: `/Users/alexyao/brain/sources/2026-12-21-aidan-wolf-quest-and-phone.md`
   - URL: `https://x.com/Aidan_Wolf/status/2135209254084862165`
   - Facts: Porting a WebXR Quest drone shooter to phone controls fast via Claude.

## Candidate Visual Diagrams

1. **Phone Safe-Zone HUD Budget:** Minimal schematic showing thumb zones, top reserved bar, and center gameplay lane (cobalt & cream).
2. **3-Check Combat Rule:** `Telegraph / Animation` <-> `Hitbox Window` <-> `Environment Occlusion`.

## Open Questions for Alex Before Outlining

1. Which of these four did you already feel hit closest to home on *Flood a School!* or *Ricochet Arena*? (Adding 2 sentences of your own studio reaction to each turns a bookmark digest into a signature Alex study note.)

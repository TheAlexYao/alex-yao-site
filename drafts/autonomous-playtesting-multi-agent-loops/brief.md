# Brief: Autonomous Playtesting with Multi-Agent Loops

- **Slug:** `autonomous-playtesting-multi-agent-loops`
- **Type:** `study-note` (`section: posts`)
- **Tags:** `Agents`, `AI + Games`
- **Diagram key:** `loop`
- **Status:** Seeded from December 2026 transcripts and X bookmarks (ready for `/blog-note outline`)

## Core Claim

Prompting an agent to "make the game better" stalls quickly. Giving one agent real controls to play the build, a separate visual critic to diagnose glitches and ugly frames, and a coding agent to patch in an isolated branch cuts two-hour manual debug loops down to 30 minutes.

## Verbatim Material (Alex's Own Words)

From `/Users/alexyao/brain/meetings/2026-12-17-system-design-agent-j-plus-community.md`:
- **L49:** *"One thing you could do is get Astra, the new 6.3 Astra model, to playtest the game, provide design feedback, and then have it improve the game as you go through it... find examples of similar games."*
- **L97:** *"Even this progress would have taken me at least 2 hours of figuring out. And it did it for me in like 30 minutes."*
- **L129:** *"No hands. Move left, collect the thing on the left. Whoa, it just glitched in the game. Dude, it's literally just playing the game, I'm not even touching anything."*
- **L221:** *"I have my agent as a creative director. I describe my goal, generate target screens and transparent layers with Nano Banana 3, and then Claude Code takes those components and builds the live site or game UI."*

From `/Users/alexyao/brain/meetings/2026-12-18-office-hours-get-unstuck.md`:
- **L183:** *"If you don't have multiple agents on what you're doing, you are literally handicapping yourself. You're working 8 hours talking to one session when you could have gotten that work done in 2 hours."*

## X Bookmark "Ball Knowledge" References

1. **GPT-6.3 Astra builds worlds, 3D, and films (`@woodxbt`):**
   - Source: `/Users/alexyao/brain/sources/2026-12-20-woodxbt-gpt-6-3-astra-builds-worlds-course.md`
   - URL: `https://x.com/woodxbt/status/2132507125611893195`
   - Key insight: Self-review contact-sheet loops where the model inspects rendered frames before declaring a scene or level done.
2. **20 open-source repos to turn Codex into a 3D studio (`@elessarxi`):**
   - Source: `/Users/alexyao/brain/sources/2026-12-20-elessarxi-20-github-repos-3d-studio.md`
   - URL: `https://x.com/elessarxi/status/2134564781247934936`
   - Key insight: Verified Mac/browser 3D stack (`SuperSplat`, `three-gpu-pathtracer`, `pmndrs/postprocessing`, `BlenderGIS`) paired with cloud mesh/rigging tools (`TRELLIS.2`, `Hunyuan3D-2`, `UniRig`).
3. **Cross-field visual reference search (`@Ibelick`):**
   - Source: `/Users/alexyao/brain/sources/2026-12-21-ibelick-find-references.md`
   - URL: `https://x.com/Ibelick/status/2134969349278404856`
   - Key insight: Give an agent a screenshot or UI frame and pull visual references from outside the current category before running a redesign pass.

## Candidate Visual Diagrams

1. **Play -> Diagnose -> Branch -> Verify Loop:** Four-node closed loop showing separation of roles (Builder vs. Fresh Visual Critic vs. Human Direction).
2. **Generate Screen First -> Decompose -> Live Code:** Showing Nano Banana 3 target image -> transparent layers + palette tokens -> live HTML/Three.js/Roblox build.

## Open Questions for Alex Before Outlining

1. Want to keep this focused strictly on autonomous playtesting, or pair it with the "Generate the screen first, then break it into code" workflow as a two-part studio architecture note?
2. Which specific glitch caught live on stream/call is the best concrete before-and-after example?

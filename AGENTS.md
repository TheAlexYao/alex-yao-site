# alexyao.me (Alex Yao Personal Technical Blog)

Static Astro 7 site deployed to Vercel (`https://www.alexyao.me`).

## Writing workflow (`/blog-note`)

Use the global `/blog-note` skill (`~/.agents/skills/blog-note/SKILL.md`) paired with `/slop-editor` (`~/.agents/skills/slop-*`) for every new essay, build log, study note, or guide:

1. **Draft workspace:** Keep works in progress under `drafts/<slug>/` (`brief.md`, `outline.md`, `draft.md`, `garbage-collection.md`, `edits/`). Astro never publishes `drafts/`.
2. **Human-first drafts:** Never generate an essay first draft in Alex's voice. Capture verbatim quotes from `~/brain/meetings/`, verified links from `~/brain/sources/`, and Alex's own brain dumps into `brief.md`. Act as a structural critic, then let Alex draft non-sequentially into `draft.md` (moving detours to `garbage-collection.md`).
3. **Editing rules (`~/hq/context/voice.md` & `~/hq/context/public-profiles.md`):**
   - Plain English first: short sentences, concrete verbs, real numbers.
   - Lead with the conclusion. Cut at least 10% dead weight before publishing.
   - Zero em dashes. Zero AI slop words (`delve`, `unlock`, `elevate`, `seamless`, `holistic`, `transformative`, `cutting-edge`, `revolutionary`, `paradigm shift`, `game-changer`, `showcase`, `vibrant`, `intricate`, `leverage`, `synergy`, `deep dive`, `unpack`, `robust`, `crucial`, `pivotal`, `landscape`, `agentic`, `no-code`, `field note`, `field notes`).
   - Mandatory framing: real production code written by agents, directed by a human. Never "no code."
   - Never include email addresses in bio copy (`hi@alexyao.me` stays in links/footer only), never pair a city name with live streaming, and never mention parked/below-bar projects (`Aineko Arcade`, `Comic Arena`, `CatchFrase`, `Desktop Pets`, `Parley`, `Nocturne`, `AinekoCoS`, `AI SDR`, `EquipmentFX`, `Flaura`, or Beatlibrary internals/counts).
4. **Publishing:** Move approved pieces into `src/content/writing/<slug>.md` with required frontmatter (`title`, `description`, `date`, `kind`, `section`, `tags`, optional `diagram`, `readingTime`, `featured`, `externalUrl`).

## Commands

- `bun install` - Install dependencies
- `bun run dev` - Local dev server
- `bun run build` - Static build to `dist/` (also updates `/llms.txt`, `/rss.xml`, `/sitemap.xml`, and `.md` companion routes)
- `bun run check` - Astro & TypeScript checks

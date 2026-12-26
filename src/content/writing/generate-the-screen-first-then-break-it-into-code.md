---
title: Generate the Screen First, Then Break It Into Code
description: Lock visual direction as an image and taste spec before asking a coding agent to write UI.
date: 2026-12-22
kind: build-log
section: posts
tags: [ai-games, agents]
diagram: pipeline
---

Lock the visual target as an image and explicit token spec first, then hand the assets and constraints to a coding agent. Flipping that order produces sharper websites and game UIs than iterating through vague text prompts in CSS or Luau.

## Why text-only UI prompts drift

Words like "clean," "playful," or "editorial" leave palette ratios, border weights, type contrast, shadow depth, and focal hierarchy unspecified. A coding model has to guess all of those visual choices while writing layout code at the same time.

Starting from an approved visual still narrows the problem immediately. Everyone sees the intended color balance, mood, and composition before a single component exists.

## The four-step pipeline we run

```text
  1. SPARK STILL          2. DECOMPOSE            3. TASTE SPEC           4. LIVE CODE
  Lock mood, palette,  -> Split clean backdrop -> Write exact HEX,     -> Coding agent builds
  type & framing in       + transparent layers    fonts, spacing &        responsive HTML,
  1 target image (2K)     (alpha PNGs / SVGs)     "avoid" rules           Three.js, or Roblox UI
```

### Step 1: Lock one visual anchor ("Spark")

Before writing layout code for a game menu, HUD, or site (including this redesign of `alexyao.me`), I generate three to four genuinely different visual directions using **Nano Banana 3** (`gemini-nano-banana-3`) alongside quick HTML/CSS layout studies.

Picking one master still forces clear choices upfront:
- What is the main surface color, and what is the single accent color?
- Where does the eye land in the first second?
- What gets removed so the screen breathes?

### Step 2: Decompose the approved still into usable layers

Once the master still is approved, modern image models handle asset prep that used to take manual masking:

- **Parallax depth planes:** Split a hero scene or game title backdrop into a clean background plate plus transparent foreground cutouts so menus react smoothly to pointer movement or scroll.
- **Character and card parts:** Decompose a character or collectible card into aligned RGBA layers (backdrop, body, outerwear, eyes, accessories) to animate blinks, breathing, and card tilt in CSS, Canvas, or Three.js.
- **Z-index typography:** Tuck live HTML or SVG headlines behind a transparent foreground cutout so type sits inside the scene instead of pasted on top.

Never chain eight edits on a drifting image. Branch every variant or cutout in one or two hops from the locked master with an explicit keep clause ("keep camera angle, lighting, and untouched elements identical").

### Step 3: Turn the still into a live Taste Spec

A still image communicates visual direction, not responsive breakpoints, exact open-license fonts, or hover states. That bridge belongs in a compact HTML reference canvas (our internal Taste Library) capturing five concrete rules:

1. **Exact palette HEX values** and surface balance (for example, `aineko.cat` pairs `#0A3FD8` cobalt blue, `#F3EBD8` warm cream, and `#050818` ink-blue).
2. **Open-license font pairings** (`Inter Tight` and `JetBrains Mono`) with explicit size and tracking scales.
3. **Interactive states** (rest, hover, focus, pressed, disabled).
4. **Motion rules** (exact duration and easing curves, or hard cuts with zero easing).
5. **An explicit "Avoid" list** (for example: no grey card borders, no neon glows, no SaaS buttons inside a game HUD).

Coding agents follow explicit visual constraints well and guess them poorly. That "Avoid" list prevents most visual drift.

I am packaging the canvases, the catalog script, and the reference-extraction skill as the [Taste Library and Screen-First UI System](/store/taste-library-ui-system/).

### Step 4: Build live code and verify across screen sizes

Now the coding agent receives the locked still, transparent assets or SVGs, CSS or Luau tokens, and responsive rules.

For browser sites, we verify desktop light, desktop dark, and 390px phone captures before shipping. For Roblox games, we pair our taste specs with studio references like [OpenGame Game UI](https://opengame.io/gui) and multi-device Roblox Studio geometry sweeps like [RoDesignerAI/roblox-skills](https://github.com/RoDesignerAI/roblox-skills) so mobile buttons never collide on phones.

## Decide with eyes first

Lock the visual target, write down the exact tokens and "Avoid" rules, and let coding agents execute against a concrete specification instead of adjectives.

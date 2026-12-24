---
title: Personal Agent OS Setup
tagline: Lean agent rules, a 5-level permission ladder, automated meeting capture with private Tailscale access, and a free-tier publishing stack.
description: Personal agent setup with rules.md templates, permission levels, Granola meeting capture and Tailscale Serve Markdown viewer, human-first writing checks, and a Cloudflare email list.
status: waitlist
price: "$79"
includes:
  - Lean rules.md and working-defaults.md templates that stay sharp when frontier models change
  - 5-level agent permission ladder from Off to Autopilot with clear approval boundaries for code, spend, and publishing
  - Hardened Granola meeting capture pipeline plus a private Tailscale Serve Markdown viewer for phone access
  - Human-first writing workflow with fresh-context cold reads and a 10% trim pass to cut filler
  - Free-tier Cloudflare Worker + D1 + Resend email list starter with double opt-in and one-click unsubscribe
relatedPost: writing-agent-rules-for-new-models
diagram: pipeline
order: 3
---

The personal operating setup behind [alexyao.me](https://www.alexyao.me) and my multi-machine agent workflow, stripped of bloated prompts and extra monthly SaaS bills.

## What it solves

- **Rules that survive model upgrades:** Replace 500-line brittle prompt files with short `rules.md` and `working-defaults.md` files paired with a 5-level permission ladder (Off to Autopilot) so agents know when to keep moving and when to stop for approval.
- **Private capture with zero public exposure:** Route Granola call transcripts into structured summaries automatically, and read workspace Markdown files from your phone over Tailscale Serve with loopback binding and token auth.
- **Human-first writing without AI filler:** Turn voice notes, transcripts, and commits into structured outlines, then run a fresh-context cold read and a 10% trim pass so every post still sounds like you.
- **Owned distribution on free tiers:** Ship a static Astro blog with raw `.md` routes, `/llms.txt`, RSS, and a Cloudflare Worker + D1 + Resend email list where every broadcast waits for explicit sign-off.

Original guides, configs, and starter code only. Everything runs on your own Mac, VPS, and free-tier Cloudflare and Resend accounts.

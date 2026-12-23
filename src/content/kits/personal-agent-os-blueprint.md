---
title: Personal Agent OS Blueprint
tagline: Capture call transcripts, run private mobile tools over Tailscale, and ship technical writing without AI slop.
description: Clean-room blueprint for wiring Granola transcripts, Tailscale Serve mobile access, multi-machine agents, and a human-first blog publishing pipeline.
status: waitlist
price: "$79"
includes:
  - Hardened Granola-to-Markdown transcript pipeline (bound cleanly to loopback / Tailscale)
  - Private Tailscale Serve mobile access pattern with token auth and zero public internet exposure
  - Human-first technical blogging skill (/blog-note + fresh-context cold read + minus-10% cut audit)
  - $0/month Cloudflare Worker + D1 + Resend email list template with double opt-in and 1-click unsubscribe
relatedPost: granola-meeting-pipeline
diagram: pipeline
order: 3
---

The exact personal operating setup behind [alexyao.me](https://www.alexyao.me) and my multi-machine workflow, stripped of bloat and extra monthly SaaS subscriptions.

## What it solves

- **Zero lost context:** Raw call transcripts turn into searchable Markdown notes your agents can ground real decisions in.
- **Own your distribution for $0/month:** Static Astro blog, `.md` companions, `/llms.txt`, RSS, and a Cloudflare + Resend email list with approval-gated broadcasts.
- **No AI-slop writing:** Turn voice notes, transcripts, and bookmarks into structured briefs and outlines while keeping your own voice in the driver's seat.

Clean-room setup guides, scripts, and templates only. Runs on your own Mac, VPS, and free-tier Cloudflare/Resend accounts.

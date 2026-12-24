---
title: SEO and AI-Search Operator
tagline: Audit technical SEO, AI crawler access, and Google Search Console data from the terminal across all your sites.
description: Multi-site CLI health auditor, Google Search Console MCP setup guide, copy-paste AI-search query recipes, and URL inspection scripts for founders running multiple domains.
status: waitlist
price: "$59"
includes:
  - Multi-site CLI health auditor (seo-health.mjs) checking live HTML, canonicals, JSON-LD schema, robots.txt, llms.txt, DNS verification, and AI crawler status
  - Google Search Console REST helper (gsc-rest.mjs) for URL Inspection and sitemap status/submission with dry-run defaults
  - Step-by-step Google Search Console MCP OAuth setup guide covering both local Desktop loopback clients and hosted Web apps
  - Copy-paste Search Console query recipes for AI Features traffic, branded vs. non-branded splits, striking-distance pages (positions 8 to 20), and low-CTR rewrites
relatedPost: writing-agent-rules-for-new-models
diagram: workspace
order: 6
---

Most solo founders and small studios ignore search and AI discovery until traffic stalls, or pay monthly fees for dashboards that only show vanity scores. This setup puts technical site health, AI crawler checks, and live Google Search Console queries directly in your terminal and coding-agent workflow.

## What it covers

- **One-command multi-site audits:** Run a single Node script against your domains to verify HTTP status, canonical tags, Open Graph metadata, structured JSON-LD schema, `/llms.txt`, and whether AI crawlers (`ClaudeBot`, `GPTBot`, `OAI-SearchBot`) get clean `200` responses.
- **Direct Google Search Console wiring:** Connect Google's native Search Console MCP server cleanly without tripping over OAuth client-type mismatches between local CLI agents and web connectors, plus a standalone REST script for URL Inspection and Sitemaps.
- **Actionable rewrite queues:** Pull exact queries sitting in positions 8 to 20 or getting high impressions with low clicks so you know which titles, meta descriptions, and pages to fix next.
- **Read-only by default:** Scheduled weekly checks generate dated Markdown reports and never mutate live repos, deploy code, or submit sitemaps unless you explicitly approve.

## Who this is built for

- Technical founders, indie studios, and creators running two to ten websites who want real search and AI-search telemetry without another SaaS subscription.
- Builders pairing coding agents with Search Console data to fix real technical issues and rewrite underperforming pages.

Original Node scripts, test suite, OAuth setup guide, and query recipes extracted from the multi-site operator we run across our own domains.

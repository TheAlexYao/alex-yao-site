# alexyao-list

The email list behind the signup boxes on alexyao.me. One Cloudflare Worker, one D1 database, and Resend for sending. It fits the free tiers, so it costs $0 a month at small scale.

It lives apart from the Astro site: the site build never touches this folder, and this Worker has no npm dependencies.

## What it does

| Route | What it does |
|---|---|
| `GET /health` | `{ ok: true }` |
| `POST /subscribe` | JSON `{ email, source?, tag?, company? }` or a plain HTML form post. Double opt-in: sends a confirm link. |
| `GET /confirm?token=` | Activates the address once, sends one welcome email, shows a confirmation page. |
| `GET /unsubscribe?token=` | Unsubscribes and shows a page. |
| `POST /unsubscribe?token=` | RFC 8058 one-click unsubscribe for mail clients. Returns `{ ok: true }`. |
| `GET /admin/stats` | Counts by status, tag, and source, plus the last 10 broadcasts. |
| `POST /admin/broadcast/preview` | `{ slug, subject, text, html?, tag? }`. Counts recipients and renders the email. Sends nothing. |
| `POST /admin/broadcast/send` | Same body plus `confirmSend: true`. Sends to active subscribers (optionally one tag). A slug can only ever be sent once. |

Admin routes need `Authorization: Bearer $LIST_ADMIN_TOKEN`. They return `401` for a missing or wrong token and `503` if the secret is not set.

### Guards

- CORS only for the origins in `ALLOWED_ORIGINS`. The exact origin is reflected, never `*`, and no credentials are allowed. A browser POST from any other origin gets `403`.
- Honeypot: a filled `company` field gets a fake success with no database write and no email.
- Rate limits in D1: 5 signups per IP per 15 minutes and 3 per address per hour. Only SHA-256 hashes of the IP and address are stored in `rate_limits`.
- Confirm tokens are 32 random bytes. Only their SHA-256 hash is stored, they expire after 48 hours, and they work once.
- Unsubscribe tokens are 32 random bytes, one per subscriber, and every email carries `List-Unsubscribe` and `List-Unsubscribe-Post` headers.
- An address that already bounced gets the same "check your email" answer, but no new email is sent to it.
- All responses are `no-store` and `Referrer-Policy: no-referrer`, so tokens in URLs never leak to other sites.

## Secrets

Set them with Wrangler. Never put them in `wrangler.toml` or commit them.

```sh
cd worker
bunx wrangler secret put RESEND_API_KEY     # Resend key that can send from alexyao.me
bunx wrangler secret put LIST_ADMIN_TOKEN   # long random string, e.g. from: openssl rand -base64 32
```

For local `wrangler dev`, put them in `worker/.dev.vars` (ignored by git).

## First deploy

1. Create the database and copy its id into `database_id` in `wrangler.toml`:
   `bunx wrangler d1 create alexyao_list`
2. Apply the schema: `bun run db:migrate:remote`
3. Set both secrets (above).
4. In Resend, verify the `alexyao.me` sending domain so `notes@alexyao.me` can send.
5. Deploy: `bun run deploy`. The custom domain `list.ainekolabs.com` is created from the `routes` entry; the `ainekolabs.com` zone must be on the same Cloudflare account.
6. Check: `curl https://list.ainekolabs.com/health`

## Tests

```sh
cd worker
bun test          # D1 is an in-memory SQLite running the real migration; Resend is a fetch mock
bun run typecheck
bun test/serve-local.ts   # the real Worker on http://127.0.0.1:8787 with in-memory D1 and fake Resend, for trying the CLI
```

## Sending a broadcast

Use the CLI in the repo root (`scripts/list-cli.mjs`):

```sh
export LIST_ADMIN_TOKEN=...            # never printed by the CLI
bun run list:stats
bun run list:draft -- <post-slug> [--tag kit:<slug>]   # writes drafts/broadcasts/<slug>.json and previews
# edit drafts/broadcasts/<slug>.json by hand
bun run list:send -- <post-slug> --confirm-send
```

## Limits to know

- Resend's free plan allows 100 emails a day and 3,000 a month. A broadcast bigger than that will partly fail; the response reports `sent` and `failed` counts.
- One send call handles up to 4,500 recipients (45 Resend batch calls, under the free Workers limit of 50 outgoing requests per call). Above that, split the send by tag.
- The slug is locked before sending. If a batch fails, the slug stays used; send the rest under a new slug and a tag filter.
- `GET /unsubscribe` acts on the first visit. Some corporate link scanners open links in emails, which can unsubscribe a reader by mistake. If that shows up in the numbers, change GET to show a confirm button that POSTs.

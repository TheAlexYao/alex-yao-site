# alexyao-list

The email list behind the signup boxes on alexyao.me. One Cloudflare Worker, one D1 database, and Resend for sending. It fits the free tiers, so it costs $0 a month at small scale.

It lives apart from the Astro site: the site build never touches this folder, and this Worker has no npm dependencies.

## What it does

| Route | What it does |
|---|---|
| `GET /health` | Runs a D1 query against the current schema. `{ ok, db, resendKey, adminToken }` as booleans only; `503` if D1 or the migration is missing. |
| `POST /subscribe` | JSON `{ email, source?, tag?, company? }` or a plain HTML form post. Double opt-in: sends a confirm link. Always answers `check_email`, whatever state the address is in. |
| `GET /confirm?token=` | Read-only. Shows a "Confirm subscription" button that POSTs. Mail scanners that open links change nothing. |
| `POST /confirm` | `token` in the form body (or query). Uses the token once, grants the requested scope, and sends the newsletter welcome once per subscriber. |
| `GET /unsubscribe?token=` | Read-only. Shows a "Confirm unsubscribe" button that POSTs `token` and `confirm=1`. |
| `POST /unsubscribe` | RFC 8058 one-click (`List-Unsubscribe=One-Click` in the body, token in query or body) returns `{ ok: true }`; the button (`confirm=1`) returns a page. A bare POST gets `400`. |
| `GET /admin/stats` | Counts by status, confirmed tag, and source, plus the last 10 broadcasts. |
| `POST /admin/broadcast/preview` | `{ slug, subject, text, html?, tag?, all? }`. Counts recipients (and what is left of a part-sent slug) and renders the email. Sends nothing. |
| `POST /admin/broadcast/send` | Same body plus `confirmSend: true`. Resumable: see below. |

### Consent scopes (tags)

- `newsletter`: the homepage and article signup boxes (and any signup with no tag).
- `store`: the `/store/` index, "hear when new releases go live".
- `product:<slug>`: one product's waitlist.
- `kits` and `kit:<slug>`: the names used before `/kits/` became `/store/`. Old rows keep them, and the Worker treats them as `store` and `product:<slug>`, including the three slugs that changed (`RENAMED_PRODUCTS` in `src/util.ts`). A broadcast to `store` or `product:<slug>` reaches them too.

A scope only lands in `tags_json` on `POST /confirm`. Until then it waits in `pending_tag`, so nobody can add a scope to someone else's address. An address that unsubscribes and signs up again starts with no scopes. Broadcasts go to `newsletter` unless the body names another `tag` or sets `all: true`, so waitlist-only readers never get essays they did not ask for.

### Broadcasts

Each send call works through up to 10 batches of 100. Every batch re-reads who is still active and has no `sent` row in `broadcast_deliveries` for this slug, so someone who unsubscribes mid-send is skipped, and a re-run of the same slug resumes without sending anyone a second copy. Batch idempotency keys come from the slug and the recipient IDs. The slug is marked `sent` once nobody is left; after that a send of the same slug gets `409`. Resuming with a different subject or audience is refused.

Admin routes need `Authorization: Bearer $LIST_ADMIN_TOKEN`. They return `401` for a missing or wrong token and `503` if the secret is not set.

### Guards

- CORS only for the origins in `ALLOWED_ORIGINS`. The exact origin is reflected, never `*`, and no credentials are allowed. A browser POST from any other origin gets `403`.
- Honeypot: a filled `company` field gets a fake success with no database write and no email.
- Rate limits in D1: 5 signups per IP per 15 minutes and 3 per address per hour. Only SHA-256 hashes of the IP and address are stored in `rate_limits`.
- A global budget of `DAILY_CONFIRM_CAP` confirmation emails per UTC day (default 60, in `wrangler.toml`) keeps public signups from using up the 100/day Resend quota. Past it, every signup gets `503` "paused for today", whatever the address.
- The confirm email is sent before its token is stored, and the stored token only changes on a row that is not active, so a failed send or a racing confirm never undoes anything.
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
bun run list:draft -- <post-slug> [--tag store | --tag product:<slug> | --all]   # newsletter by default; writes drafts/broadcasts/<slug>.json and previews
# edit drafts/broadcasts/<slug>.json by hand
bun run list:send -- <post-slug> --confirm-send   # prints audience and count first; resumes until done
```

## Limits to know

- Resend's free plan allows 100 emails a day and 3,000 a month. A broadcast bigger than the day's quota stops with failed batches; run the same send again the next day and it picks up where it stopped.
- One send call handles up to 1,000 recipients (10 batches), well under the free Workers limits of 50 subrequests and 50 D1 queries per call. The CLI keeps calling until the slug is done.

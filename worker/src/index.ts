// alexyao.me email list: double opt-in signup, link-scanner-safe confirm and
// unsubscribe (GET shows a page, POST changes state), RFC 8058 one-click
// unsubscribe, and a small authenticated admin API for stats and resumable
// broadcasts.
// Runtime: Cloudflare Workers + D1 + Resend. No npm dependencies.

import {
  broadcastBodies,
  broadcastEmail,
  confirmEmail,
  page,
  scopeLabel,
  sendBatch,
  sendEmail,
  unsubscribeUrl,
  welcomeEmail,
  type BroadcastContent,
} from './email';
import type { D1PreparedStatement, Env, ExecutionContext, SubscriberRow } from './types';
import {
  BROADCAST_SLUG_RE,
  NEWSLETTER_TAG,
  STORE_TAG,
  TOKEN_RE,
  allowedOrigins,
  canonicalTag,
  corsHeaders,
  equivalentTags,
  escapeHtml,
  html,
  json,
  mergeTag,
  normalizeEmail,
  nowIso,
  optionalSlug,
  parseTags,
  randomToken,
  safeEqual,
  sha256Hex,
} from './util';

export type { Env } from './types';

const CONFIRM_TTL_MS = 48 * 60 * 60 * 1000;
export const LIMITS = {
  ip: { max: 5, windowSec: 15 * 60 },
  email: { max: 3, windowSec: 60 * 60 },
} as const;
/** Confirmation emails per UTC day unless DAILY_CONFIRM_CAP says otherwise. Resend free allows 100/day in all. */
export const DEFAULT_DAILY_CONFIRM_CAP = 60;
export const BATCH_SIZE = 100; // Resend batch limit
// Each batch costs one Resend call and two D1 calls. Ten batches keep one
// request well under the free-plan limits of 50 subrequests and 50 D1 queries.
// Larger lists finish over several calls: the send resumes where it stopped.
export const MAX_BATCHES = 10;

const CHECK_EMAIL = 'Check your inbox to confirm your email.';
const PAUSED = 'Signups are paused for today. Try again tomorrow.';

export default {
  async fetch(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    const url = new URL(request.url);
    const origin = request.headers.get('Origin');
    const allowed = origin && allowedOrigins(env).includes(origin) ? origin : null;

    if (request.method === 'OPTIONS') {
      if (!allowed) return withVary(new Response(null, { status: 403 }));
      return withVary(new Response(null, { status: 204, headers: corsHeaders(allowed) }));
    }

    let response: Response;
    try {
      response = await route(request, url, env, ctx, { origin, allowed });
    } catch (error) {
      console.error('Unhandled error', error);
      response = json({ ok: false, error: 'Something went wrong. Try again in a minute.' }, 500);
    }
    if (allowed) for (const [key, value] of Object.entries(corsHeaders(allowed))) response.headers.set(key, value);
    return withVary(response);
  },
};

function withVary(response: Response): Response {
  response.headers.append('Vary', 'Origin');
  return response;
}

interface OriginInfo {
  origin: string | null;
  allowed: string | null;
}

async function route(request: Request, url: URL, env: Env, ctx: ExecutionContext, origin: OriginInfo): Promise<Response> {
  const { pathname } = url;
  const method = request.method;

  if (pathname === '/health') return method === 'GET' || method === 'HEAD' ? health(env, method) : notAllowed();
  if (pathname === '/subscribe') return method === 'POST' ? subscribe(request, env, ctx, origin) : notAllowed();
  if (pathname === '/confirm') {
    if (method === 'GET') return confirmPage(url, env);
    if (method === 'POST') return confirmSubmit(request, url, env);
    return notAllowed();
  }
  if (pathname === '/unsubscribe') {
    if (method === 'GET') return unsubscribePage(url, env);
    if (method === 'POST') return unsubscribeSubmit(request, url, env);
    return notAllowed();
  }
  if (pathname.startsWith('/admin/')) {
    const denied = await checkAdmin(request, env);
    if (denied) return denied;
    if (pathname === '/admin/stats' && method === 'GET') return stats(env);
    if (pathname === '/admin/broadcast/preview' && method === 'POST') return broadcastPreview(request, env);
    if (pathname === '/admin/broadcast/send' && method === 'POST') return broadcastSend(request, env);
    return json({ ok: false, error: 'Not found' }, 404);
  }
  if (pathname === '/' && method === 'GET') return new Response(null, { status: 302, headers: { Location: `${env.SITE_URL}/` } });
  return json({ ok: false, error: 'Not found' }, 404);
}

const notAllowed = () => json({ ok: false, error: 'Method not allowed' }, 405);

// ------------------------------------------------------------------ health

async function health(env: Env, method: string): Promise<Response> {
  let db = false;
  try {
    // Proves the binding works and the current migration (new columns and tables) is applied.
    await env.DB.prepare('SELECT 1 AS one, pending_tag, welcomed_at FROM subscribers LIMIT 1').first();
    await env.DB.prepare('SELECT 1 AS one FROM broadcast_deliveries LIMIT 1').first();
    db = true;
  } catch (error) {
    console.error('Health check: D1 query failed', error);
  }
  // Booleans only: never echo secret values.
  const resendKey = Boolean(env.RESEND_API_KEY);
  const adminToken = Boolean(env.LIST_ADMIN_TOKEN);
  const res = json({ ok: db && resendKey && adminToken, db, resendKey, adminToken }, db ? 200 : 503);
  return method === 'HEAD' ? new Response(null, { status: res.status, headers: res.headers }) : res;
}

// --------------------------------------------------------------- form input

/** Read a POST body as flat string fields: JSON, multipart, or urlencoded (the default, as RFC 8058 senders use). */
async function readFields(request: Request): Promise<Record<string, string>> {
  const type = (request.headers.get('Content-Type') ?? '').toLowerCase();
  const out: Record<string, string> = {};
  try {
    if (type.includes('application/json')) {
      const body: unknown = await request.json();
      if (body && typeof body === 'object') {
        for (const [key, value] of Object.entries(body)) if (typeof value === 'string') out[key] = value;
      }
    } else if (type.includes('multipart/form-data')) {
      const form = await request.formData();
      form.forEach((value, key) => {
        if (typeof value === 'string') out[key] = value;
      });
    } else {
      new URLSearchParams(await request.text()).forEach((value, key) => (out[key] = value));
    }
  } catch {
    // An unreadable body has no fields.
  }
  return out;
}

// --------------------------------------------------------------- subscribe

interface SubscribeInput {
  email?: unknown;
  source?: unknown;
  tag?: unknown;
  company?: unknown;
}

async function readSubscribeInput(request: Request): Promise<{ input: SubscribeInput; isForm: boolean } | null> {
  const type = (request.headers.get('Content-Type') ?? '').toLowerCase();
  if (type.includes('application/json')) {
    try {
      const body: unknown = await request.json();
      return body && typeof body === 'object' ? { input: body as SubscribeInput, isForm: false } : null;
    } catch {
      return null;
    }
  }
  if (type.includes('application/x-www-form-urlencoded') || type.includes('multipart/form-data')) {
    try {
      const form = await request.formData();
      const field = (name: string) => {
        const value = form.get(name);
        return typeof value === 'string' ? value : undefined;
      };
      return { input: { email: field('email'), source: field('source'), tag: field('tag'), company: field('company') }, isForm: true };
    } catch {
      return null;
    }
  }
  return null;
}

export function dailyConfirmCap(env: Env): number {
  const cap = Number.parseInt(env.DAILY_CONFIRM_CAP ?? '', 10);
  return Number.isFinite(cap) && cap >= 0 ? cap : DEFAULT_DAILY_CONFIRM_CAP;
}

async function subscribe(request: Request, env: Env, ctx: ExecutionContext, origin: OriginInfo): Promise<Response> {
  // A browser on a site we do not know: refuse before doing any work.
  if (origin.origin && !origin.allowed) return json({ ok: false, error: 'Origin not allowed' }, 403);

  const parsed = await readSubscribeInput(request);
  const isForm = parsed?.isForm ?? false;
  const reply = (status: number, body: { ok: boolean; status?: string; message?: string; error?: string }) =>
    isForm ? formPage(env, status, body) : json(body, status);
  // Every accepted address gets this exact answer, whatever its state, so the
  // endpoint never tells anyone whether an address is on the list.
  const accepted = () => reply(200, { ok: true, status: 'check_email', message: CHECK_EMAIL });

  if (!parsed) return reply(400, { ok: false, error: 'Send JSON or a form with an email field.' });
  const { input } = parsed;

  // Honeypot: bots fill every field. Pretend it worked and do nothing.
  if (typeof input.company === 'string' && input.company.trim() !== '') return accepted();

  const email = normalizeEmail(input.email);
  if (!email) return reply(400, { ok: false, error: 'That email address does not look right.' });
  const source = optionalSlug(input.source);
  const requestedTag = optionalSlug(input.tag);
  if (source === null || requestedTag === null) return reply(400, { ok: false, error: 'Invalid source or tag.' });
  // No tag means the general newsletter.
  const tag = requestedTag ?? NEWSLETTER_TAG;

  const nowSec = Math.floor(Date.now() / 1000);
  const ip = request.headers.get('CF-Connecting-IP') ?? 'unknown';
  const [ipHash, emailHash] = await Promise.all([sha256Hex(`ip:${ip}`), sha256Hex(`email:${email}`)]);
  if (!(await hit(env, `sub-ip:${ipHash}`, LIMITS.ip.max, LIMITS.ip.windowSec, nowSec)) ||
      !(await hit(env, `sub-email:${emailHash}`, LIMITS.email.max, LIMITS.email.windowSec, nowSec))) {
    return reply(429, { ok: false, error: 'Too many tries. Wait a few minutes and try again.' });
  }
  // Now and then, clear out rate-limit rows older than a day.
  if (Math.random() < 0.02) {
    ctx.waitUntil(env.DB.prepare('DELETE FROM rate_limits WHERE window_start < ?').bind(nowSec - 86400).run().catch(() => undefined));
  }

  // Global daily budget for confirmation emails, checked before looking at the
  // address so a full budget answers every address the same way.
  const cap = dailyConfirmCap(env);
  const budgetBucket = `global:confirm:${new Date(nowSec * 1000).toISOString().slice(0, 10)}`;
  const used = await env.DB.prepare('SELECT count FROM rate_limits WHERE bucket = ?').bind(budgetBucket).first<{ count: number }>();
  if (Number(used?.count ?? 0) >= cap) return reply(503, { ok: false, error: PAUSED });

  const existing = await env.DB.prepare('SELECT * FROM subscribers WHERE email = ?').bind(email).first<SubscriberRow>();

  // The address bounced before: do not send again (repeated bounces hurt delivery for everyone).
  if (existing?.status === 'bounced') return accepted();
  // Already active with this scope (under its current or legacy name): nothing to confirm, and no duplicate mail.
  if (existing?.status === 'active') {
    const confirmed = parseTags(existing.tags_json);
    if (equivalentTags(tag).some((name) => confirmed.includes(name))) return accepted();
  }

  if (!(await hit(env, budgetBucket, cap, 2 * 86400, nowSec))) return reply(503, { ok: false, error: PAUSED });

  const confirmToken = randomToken();
  const confirmHash = await sha256Hex(confirmToken);
  const expires = new Date(Date.now() + CONFIRM_TTL_MS).toISOString();

  // Send first. The token is only stored once Resend accepted the email, so a
  // failed send never replaces a token the reader already has.
  const confirmUrl = `${env.PUBLIC_BASE_URL}/confirm?token=${encodeURIComponent(confirmToken)}`;
  const sent = await sendEmail(env, confirmEmail(env, email, confirmUrl, tag));
  if (!sent.ok) {
    console.error('Confirm email failed', sent.status);
    return reply(502, { ok: false, error: 'Could not send the confirmation email. Try again in a minute.' });
  }

  if (!existing) {
    await env.DB.prepare(
      `INSERT INTO subscribers (email, status, source, tags_json, pending_tag, confirm_token_hash, confirm_expires_at, unsub_token, created_at)
       VALUES (?, 'pending', ?, '[]', ?, ?, ?, ?, ?)
       ON CONFLICT(email) DO UPDATE SET
         pending_tag = excluded.pending_tag,
         confirm_token_hash = excluded.confirm_token_hash,
         confirm_expires_at = excluded.confirm_expires_at
       WHERE subscribers.status = 'pending'`,
    )
      .bind(email, source ?? 'site', tag, confirmHash, expires, randomToken(), nowIso())
      .run();
  } else if (existing.status === 'active') {
    // Stay active on the scopes already confirmed; the new scope waits for POST /confirm.
    await env.DB.prepare(
      `UPDATE subscribers SET pending_tag = ?, confirm_token_hash = ?, confirm_expires_at = ?
        WHERE id = ? AND status = 'active'`,
    )
      .bind(tag, confirmHash, expires, existing.id)
      .run();
  } else {
    // pending or unsubscribed: a fresh confirmation. Someone who unsubscribed
    // starts again with no scopes, so old consent is not revived. The status
    // guard means a racing confirm that made the row active is never undone.
    await env.DB.prepare(
      `UPDATE subscribers
          SET status = 'pending',
              tags_json = CASE WHEN status = 'unsubscribed' THEN '[]' ELSE tags_json END,
              pending_tag = ?, confirm_token_hash = ?, confirm_expires_at = ?
        WHERE id = ? AND status IN ('pending', 'unsubscribed')`,
    )
      .bind(tag, confirmHash, expires, existing.id)
      .run();
  }
  return accepted();
}

/** Count one attempt in a fixed window. Returns false when the bucket is over its limit. */
async function hit(env: Env, bucket: string, max: number, windowSec: number, nowSec: number): Promise<boolean> {
  const row = await env.DB.prepare(
    `INSERT INTO rate_limits (bucket, count, window_start) VALUES (?1, 1, ?2)
     ON CONFLICT(bucket) DO UPDATE SET
       count = CASE WHEN rate_limits.window_start <= ?3 THEN 1 ELSE rate_limits.count + 1 END,
       window_start = CASE WHEN rate_limits.window_start <= ?3 THEN ?2 ELSE rate_limits.window_start END
     RETURNING count`,
  )
    .bind(bucket, nowSec, nowSec - windowSec)
    .first<{ count: number }>();
  return (row?.count ?? 1) <= max;
}

function formPage(env: Env, status: number, body: { ok: boolean; status?: string; message?: string; error?: string }): Response {
  if (body.ok) {
    return html(
      page(env, {
        title: 'Check your inbox',
        heading: 'Check your inbox',
        body: '<p>If that address needs confirming, a link is on its way. It works for 48 hours.</p><p>No email after a few minutes? Check spam, or try again.</p>',
      }),
      status,
    );
  }
  return html(
    page(env, {
      title: 'Could not subscribe',
      heading: 'That did not work',
      body: `<p>${escapeHtml(body.error ?? 'Something went wrong.')}</p>`,
      button: 'Back to the site',
    }),
    status,
  );
}

// ----------------------------------------------------------------- confirm

function confirmExpired(env: Env): Response {
  return html(
    page(env, {
      title: 'Link expired',
      heading: 'This link expired or was already used',
      body: '<p>Confirm links work once and only for 48 hours. Sign up again on the site and I will send a fresh one.</p>',
    }),
    400,
  );
}

/** Read-only token lookup. Null for malformed, unknown, used, or expired tokens. */
async function findConfirmRow(env: Env, token: string): Promise<{ row: SubscriberRow; hash: string } | null> {
  if (!TOKEN_RE.test(token)) return null;
  const hash = await sha256Hex(token);
  const row = await env.DB.prepare(
    `SELECT * FROM subscribers
      WHERE confirm_token_hash = ? AND confirm_expires_at > ? AND status IN ('pending', 'active')`,
  )
    .bind(hash, nowIso())
    .first<SubscriberRow>();
  return row ? { row, hash } : null;
}

/** GET /confirm: shows a button. Changes nothing, so mail scanners that open links cannot confirm anyone. */
async function confirmPage(url: URL, env: Env): Promise<Response> {
  const token = url.searchParams.get('token') ?? '';
  const found = await findConfirmRow(env, token);
  if (!found) return confirmExpired(env);
  return html(
    page(env, {
      title: 'Confirm your email',
      heading: 'One more click',
      body: `<p>Confirm that you want ${escapeHtml(scopeLabel(found.row.pending_tag))} at this address.</p>`,
      form: { action: '/confirm', fields: { token }, label: 'Confirm subscription' },
    }),
  );
}

/** POST /confirm: the only place a confirm token is used up and a scope is granted. */
async function confirmSubmit(request: Request, url: URL, env: Env): Promise<Response> {
  const fields = await readFields(request);
  const token = fields.token ?? url.searchParams.get('token') ?? '';
  const found = await findConfirmRow(env, token);
  if (!found) return confirmExpired(env);
  const { row, hash } = found;

  const tag = row.pending_tag ?? NEWSLETTER_TAG;
  const now = nowIso();
  // Single use: the hash and expiry in the WHERE clause make a second, racing submit change nothing.
  const result = await env.DB.prepare(
    `UPDATE subscribers
        SET status = 'active', tags_json = ?, pending_tag = NULL, confirmed_at = ?,
            confirm_token_hash = NULL, confirm_expires_at = NULL, unsubscribed_at = NULL
      WHERE id = ? AND confirm_token_hash = ? AND confirm_expires_at > ? AND status IN ('pending', 'active')`,
  )
    .bind(mergeTag(row.tags_json, tag), now, row.id, hash, now)
    .run();
  if ((result.meta.changes ?? 0) !== 1) return confirmExpired(env);

  if (tag !== NEWSLETTER_TAG) {
    const storeList = canonicalTag(tag) === STORE_TAG;
    return html(
      page(env, {
        title: storeList ? 'You are on the store list' : 'You are on the waitlist',
        heading: storeList ? 'You are on the store list' : 'You are on the waitlist',
        body: `<p>Thanks for confirming. You will get ${escapeHtml(scopeLabel(tag))}. Nothing else.</p>`,
      }),
    );
  }

  // Newsletter welcome: claim it first so it goes out at most once per subscriber.
  let welcomed = false;
  const claim = await env.DB.prepare('UPDATE subscribers SET welcomed_at = ? WHERE id = ? AND welcomed_at IS NULL').bind(now, row.id).run();
  if ((claim.meta.changes ?? 0) === 1) {
    const sent = await sendEmail(env, welcomeEmail(env, row.email, unsubscribeUrl(env, row.unsub_token)), `welcome/${row.id}/${now}`);
    if (sent.ok) welcomed = true;
    else {
      console.error('Welcome email failed', sent.status);
      await env.DB.prepare('UPDATE subscribers SET welcomed_at = NULL WHERE id = ? AND welcomed_at = ?').bind(row.id, now).run();
    }
  }

  return html(
    page(env, {
      title: 'You are on the list',
      heading: 'You are on the list',
      body: welcomed
        ? '<p>Thanks for confirming. Check your inbox for a welcome note with three good places to start.</p><p>New posts, benchmarks, and releases will land in your inbox. No weekly fluff.</p>'
        : '<p>Thanks for confirming. New posts, benchmarks, and releases will land in your inbox. No weekly fluff.</p>',
    }),
  );
}

// ------------------------------------------------------------- unsubscribe

async function findUnsubRow(env: Env, token: string): Promise<Pick<SubscriberRow, 'id' | 'status'> | null> {
  if (!TOKEN_RE.test(token)) return null;
  const row = await env.DB.prepare('SELECT id, unsub_token, status FROM subscribers WHERE unsub_token = ?')
    .bind(token)
    .first<Pick<SubscriberRow, 'id' | 'unsub_token' | 'status'>>();
  if (!row || !(await safeEqual(row.unsub_token, token))) return null;
  return row;
}

function unsubInvalidPage(env: Env): Response {
  return html(
    page(env, {
      title: 'Link not recognised',
      heading: 'This unsubscribe link is not valid',
      body: `<p>Reply to any email from the list, or write to <a href="mailto:${escapeHtml(env.REPLY_TO)}">${escapeHtml(env.REPLY_TO)}</a>, and I will take you off by hand.</p>`,
    }),
    400,
  );
}

function unsubDonePage(env: Env): Response {
  return html(
    page(env, {
      title: 'Unsubscribed',
      heading: 'You are unsubscribed',
      body: '<p>You will not get any more emails from this list. Changed your mind? Sign up again on the site any time.</p>',
    }),
  );
}

/** GET /unsubscribe: shows a button. Changes nothing, so link scanners cannot unsubscribe anyone. */
async function unsubscribePage(url: URL, env: Env): Promise<Response> {
  const token = url.searchParams.get('token') ?? '';
  const row = await findUnsubRow(env, token);
  if (!row) return unsubInvalidPage(env);
  if (row.status === 'unsubscribed') return unsubDonePage(env);
  return html(
    page(env, {
      title: 'Unsubscribe',
      heading: 'Unsubscribe from the list?',
      body: "<p>You will stop getting every email from Alex Yao's list: new posts, releases, and any waitlists.</p>",
      form: { action: '/unsubscribe', fields: { token, confirm: '1' }, label: 'Confirm unsubscribe' },
      button: 'Keep me on the list',
    }),
  );
}

/**
 * POST /unsubscribe, two ways:
 *  - RFC 8058 one-click from a mail client: body List-Unsubscribe=One-Click, answers JSON.
 *  - The button on the GET page: confirm=1, answers with a page.
 * A bare POST with neither is refused.
 */
async function unsubscribeSubmit(request: Request, url: URL, env: Env): Promise<Response> {
  const fields = await readFields(request);
  const oneClick = fields['List-Unsubscribe'] === 'One-Click';
  const browser = fields.confirm === '1';
  if (!oneClick && !browser) {
    return json({ ok: false, error: 'Send List-Unsubscribe=One-Click, or use the button on the unsubscribe page.' }, 400);
  }
  const token = fields.token ?? url.searchParams.get('token') ?? '';
  const row = await findUnsubRow(env, token);
  if (!row) return oneClick ? json({ ok: false, error: 'Invalid unsubscribe link' }, 400) : unsubInvalidPage(env);

  // Bounced rows stay bounced so the address is never mailed again.
  await env.DB.prepare(
    `UPDATE subscribers
        SET status = 'unsubscribed', unsubscribed_at = ?, pending_tag = NULL, confirm_token_hash = NULL, confirm_expires_at = NULL
      WHERE id = ? AND status IN ('pending', 'active')`,
  )
    .bind(nowIso(), row.id)
    .run();

  return oneClick ? json({ ok: true }) : unsubDonePage(env);
}

// ------------------------------------------------------------------- admin

async function checkAdmin(request: Request, env: Env): Promise<Response | null> {
  if (!env.LIST_ADMIN_TOKEN) return json({ ok: false, error: 'Admin API is not configured' }, 503);
  const header = request.headers.get('Authorization') ?? '';
  const match = /^Bearer\s+(.+)$/i.exec(header);
  if (!match || !(await safeEqual(match[1]!.trim(), env.LIST_ADMIN_TOKEN))) {
    return json({ ok: false, error: 'Unauthorized' }, 401, { 'WWW-Authenticate': 'Bearer' });
  }
  return null;
}

async function stats(env: Env): Promise<Response> {
  const [statusRows, activeTagRows, sourceRows, recent] = await Promise.all([
    env.DB.prepare('SELECT status, COUNT(*) AS n FROM subscribers GROUP BY status').all<{ status: string; n: number }>(),
    env.DB.prepare("SELECT tags_json FROM subscribers WHERE status = 'active'").all<{ tags_json: string }>(),
    env.DB.prepare(
      "SELECT source, COUNT(*) AS n FROM subscribers WHERE status = 'active' GROUP BY source ORDER BY n DESC, source",
    ).all<{ source: string; n: number }>(),
    env.DB.prepare(
      `SELECT slug, subject, tag_filter, status, recipient_count, started_at, sent_at
         FROM broadcasts ORDER BY COALESCE(sent_at, started_at) DESC, id DESC LIMIT 10`,
    ).all(),
  ]);
  const byStatus: Record<string, number> = {};
  for (const row of statusRows.results) byStatus[row.status] = Number(row.n);
  const tagCounts = new Map<string, number>();
  for (const row of activeTagRows.results) {
    const seen = new Set(parseTags(row.tags_json).map(canonicalTag));
    for (const tag of seen) tagCounts.set(tag, (tagCounts.get(tag) ?? 0) + 1);
  }
  const byTag: Record<string, number> = {};
  for (const [tag, n] of [...tagCounts.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))) {
    byTag[tag] = n;
  }
  const bySource: Record<string, number> = {};
  for (const row of sourceRows.results) bySource[row.source] = Number(row.n);
  const total = Object.values(byStatus).reduce((sum, n) => sum + n, 0);
  return json({
    ok: true,
    total,
    active: byStatus.active ?? 0,
    pending: byStatus.pending ?? 0,
    unsubscribed: byStatus.unsubscribed ?? 0,
    bounced: byStatus.bounced ?? 0,
    byTag,
    bySource,
    recentBroadcasts: recent.results,
  });
}

interface BroadcastInput extends BroadcastContent {
  slug: string;
  /** The audience tag, or null for every active subscriber (only with all: true). */
  audienceTag: string | null;
}

async function readBroadcast(request: Request): Promise<{ input: BroadcastInput; confirmSend: unknown } | Response> {
  let body: Record<string, unknown>;
  try {
    const raw: unknown = await request.json();
    if (!raw || typeof raw !== 'object') throw new Error('not an object');
    body = raw as Record<string, unknown>;
  } catch {
    return json({ ok: false, error: 'Send a JSON body.' }, 400);
  }
  const errors: string[] = [];
  const slug = typeof body.slug === 'string' ? body.slug.trim() : '';
  if (!BROADCAST_SLUG_RE.test(slug)) errors.push('slug must be lowercase letters, numbers, and hyphens');
  const subject = typeof body.subject === 'string' ? body.subject.trim() : '';
  if (!subject || subject.length > 200) errors.push('subject is required (max 200 characters)');
  const text = typeof body.text === 'string' ? body.text : '';
  if (!text.trim() || text.length > 100_000) errors.push('text is required (max 100,000 characters)');
  if (body.html !== undefined && body.html !== null && (typeof body.html !== 'string' || body.html.length > 200_000)) {
    errors.push('html must be a string (max 200,000 characters)');
  }
  const tag = optionalSlug(body.tag);
  if (tag === null) errors.push('tag must match ^[a-z0-9:_-]{1,64}$');
  if (body.all !== undefined && body.all !== true && body.all !== false) errors.push('all must be true or false');
  const all = body.all === true;
  if (all && tag) errors.push('use either tag or all: true, not both');
  if (errors.length) return json({ ok: false, error: errors.join('; ') }, 400);
  return {
    input: {
      slug,
      subject,
      text,
      html: typeof body.html === 'string' ? body.html : undefined,
      // Without an explicit tag, a broadcast goes to newsletter subscribers only,
      // never to people who only joined the store list or a waitlist.
      audienceTag: all ? null : (tag ?? NEWSLETTER_TAG),
    },
    confirmSend: body.confirmSend,
  };
}

const audienceLabel = (tag: string | null) => tag ?? 'all';

/** ?1 below. Includes legacy names, so a store or product send also reaches people who joined as kits or kit:<slug>. */
const audienceParam = (tag: string | null) => (tag === null ? null : JSON.stringify(equivalentTags(tag)));

// ?1 = JSON array of audience tags (NULL = every active subscriber), ?2 = broadcast slug.
const RECIPIENT_WHERE = `status = 'active' AND (?1 IS NULL OR EXISTS (SELECT 1 FROM json_each(subscribers.tags_json) WHERE value IN (SELECT value FROM json_each(?1))))`;
const UNSENT_WHERE = `${RECIPIENT_WHERE} AND NOT EXISTS (
  SELECT 1 FROM broadcast_deliveries d WHERE d.broadcast_slug = ?2 AND d.subscriber_id = subscribers.id AND d.status = 'sent')`;

interface BroadcastRow {
  slug: string;
  subject: string;
  tag_filter: string | null;
  status: 'sending' | 'sent';
}

async function countRecipients(env: Env, tag: string | null, slug: string): Promise<{ total: number; remaining: number }> {
  const [total, remaining] = await Promise.all([
    env.DB.prepare(`SELECT COUNT(*) AS n FROM subscribers WHERE ${RECIPIENT_WHERE}`).bind(audienceParam(tag)).first<{ n: number }>(),
    env.DB.prepare(`SELECT COUNT(*) AS n FROM subscribers WHERE ${UNSENT_WHERE}`).bind(audienceParam(tag), slug).first<{ n: number }>(),
  ]);
  return { total: Number(total?.n ?? 0), remaining: Number(remaining?.n ?? 0) };
}

async function broadcastPreview(request: Request, env: Env): Promise<Response> {
  const parsed = await readBroadcast(request);
  if (parsed instanceof Response) return parsed;
  const { input } = parsed;
  const [existing, counts] = await Promise.all([
    env.DB.prepare('SELECT slug, subject, tag_filter, status FROM broadcasts WHERE slug = ?').bind(input.slug).first<BroadcastRow>(),
    countRecipients(env, input.audienceTag, input.slug),
  ]);
  const sample = broadcastBodies(input, `${env.PUBLIC_BASE_URL}/unsubscribe?token=PREVIEW`);
  return json({
    ok: true,
    audience: audienceLabel(input.audienceTag),
    tag: input.audienceTag,
    recipientCount: counts.total,
    remainingCount: counts.remaining,
    broadcastStatus: existing?.status ?? null,
    alreadySent: existing?.status === 'sent',
    subject: input.subject,
    previewText: sample.text,
    previewHtml: sample.html,
  });
}

async function broadcastSend(request: Request, env: Env): Promise<Response> {
  const parsed = await readBroadcast(request);
  if (parsed instanceof Response) return parsed;
  if (parsed.confirmSend !== true) return json({ ok: false, error: 'Set confirmSend: true to send.' }, 400);
  const { input } = parsed;
  const tag = input.audienceTag;
  if (!env.RESEND_API_KEY) return json({ ok: false, error: 'RESEND_API_KEY is not set' }, 503);

  const existing = await env.DB.prepare('SELECT slug, subject, tag_filter, status FROM broadcasts WHERE slug = ?')
    .bind(input.slug)
    .first<BroadcastRow>();
  if (existing?.status === 'sent') return json({ ok: false, error: `Broadcast "${input.slug}" was already sent.` }, 409);
  const existingCanonicalTag = existing?.tag_filter ? canonicalTag(existing.tag_filter) : null;
  const requestedCanonicalTag = tag ? canonicalTag(tag) : null;
  if (existing && (existingCanonicalTag !== requestedCanonicalTag || existing.subject !== input.subject)) {
    return json(
      {
        ok: false,
        error: `Broadcast "${input.slug}" is part-sent to audience "${audienceLabel(existing.tag_filter)}" with subject "${existing.subject}". Resume it with the same draft.`,
      },
      409,
    );
  }

  if (!existing) {
    const { remaining } = await countRecipients(env, tag, input.slug);
    if (remaining === 0) {
      return json({ ok: false, error: `No active subscribers in audience "${audienceLabel(tag)}". Nothing sent, and the slug is still free.` }, 400);
    }
    // Lock the slug. UNIQUE(slug) makes a second, concurrent first send fail here.
    try {
      await env.DB.prepare("INSERT INTO broadcasts (slug, subject, tag_filter, status, recipient_count, started_at) VALUES (?, ?, ?, 'sending', 0, ?)")
        .bind(input.slug, input.subject, tag, nowIso())
        .run();
    } catch (error) {
      if (/UNIQUE/i.test(String(error))) return json({ ok: false, error: `Broadcast "${input.slug}" is already being sent. Re-run to resume.` }, 409);
      throw error;
    }
  }

  // Each batch re-reads who is still active and not yet sent, so someone who
  // unsubscribes mid-broadcast is skipped and a resume never sends twice.
  // The cursor stops a failed batch from being retried within this same call.
  let sent = 0;
  let failed = 0;
  let cursor = 0;
  for (let batch = 0; batch < MAX_BATCHES; batch++) {
    const rows = (
      await env.DB.prepare(`SELECT id, email, unsub_token FROM subscribers WHERE ${UNSENT_WHERE} AND id > ?3 ORDER BY id LIMIT ${BATCH_SIZE}`)
        .bind(audienceParam(tag), input.slug, cursor)
        .all<Pick<SubscriberRow, 'id' | 'email' | 'unsub_token'>>()
    ).results;
    if (rows.length === 0) break;
    cursor = rows[rows.length - 1]!.id;

    // Same recipients, same key: if a batch reached Resend but was not recorded, a retry is deduplicated.
    const ids = rows.map((row) => row.id).sort((a, b) => a - b);
    const key = `broadcast/${input.slug}/${(await sha256Hex(ids.join(','))).slice(0, 32)}`;
    const emails = rows.map((row) => broadcastEmail(env, input, row.email, unsubscribeUrl(env, row.unsub_token)));
    const result = await sendBatch(env, emails, key);
    const status = result.ok ? 'sent' : 'failed';
    if (result.ok) sent += rows.length;
    else {
      failed += rows.length;
      console.error('Broadcast batch failed', input.slug, batch, result.status);
    }
    const now = nowIso();
    const statements: D1PreparedStatement[] = rows.map((row) =>
      env.DB.prepare(
        `INSERT INTO broadcast_deliveries (broadcast_slug, subscriber_id, status, updated_at) VALUES (?, ?, ?, ?)
         ON CONFLICT(broadcast_slug, subscriber_id) DO UPDATE SET status = excluded.status, updated_at = excluded.updated_at
         WHERE broadcast_deliveries.status != 'sent'`,
      ).bind(input.slug, row.id, status, now),
    );
    await env.DB.batch(statements);
  }

  const [{ remaining }, delivered] = await Promise.all([
    countRecipients(env, tag, input.slug),
    env.DB.prepare("SELECT COUNT(*) AS n FROM broadcast_deliveries WHERE broadcast_slug = ? AND status = 'sent'").bind(input.slug).first<{ n: number }>(),
  ]);
  const deliveredCount = Number(delivered?.n ?? 0);
  const done = remaining === 0;
  if (done) {
    await env.DB.prepare("UPDATE broadcasts SET status = 'sent', sent_at = ?, recipient_count = ? WHERE slug = ?")
      .bind(nowIso(), deliveredCount, input.slug)
      .run();
  } else {
    await env.DB.prepare('UPDATE broadcasts SET recipient_count = ? WHERE slug = ?').bind(deliveredCount, input.slug).run();
  }
  return json({
    ok: failed === 0 && done,
    slug: input.slug,
    audience: audienceLabel(tag),
    status: done ? 'sent' : 'sending',
    resumed: Boolean(existing),
    sent,
    failed,
    remaining,
    delivered: deliveredCount,
  });
}

// Exported for tests.
export { parseTags };

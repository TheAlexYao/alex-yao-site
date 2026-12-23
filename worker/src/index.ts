// alexyao.me email list: double opt-in signup, one-click unsubscribe, and a
// small authenticated admin API for stats and broadcasts.
// Runtime: Cloudflare Workers + D1 + Resend. No npm dependencies.

import {
  broadcastBodies,
  broadcastEmail,
  confirmEmail,
  page,
  sendBatch,
  sendEmail,
  unsubscribeUrl,
  welcomeEmail,
  type BroadcastContent,
} from './email';
import type { Env, ExecutionContext, SubscriberRow } from './types';
import {
  BROADCAST_SLUG_RE,
  TOKEN_RE,
  allowedOrigins,
  corsHeaders,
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
const BATCH_SIZE = 100; // Resend batch limit
// Free Workers allow 50 subrequests per request; keep headroom for D1 and retries.
const MAX_BATCHES = 45;

const CHECK_EMAIL = 'Check your inbox to confirm your email.';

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

  if (pathname === '/health') return method === 'GET' || method === 'HEAD' ? json({ ok: true }) : notAllowed();
  if (pathname === '/subscribe') return method === 'POST' ? subscribe(request, env, ctx, origin) : notAllowed();
  if (pathname === '/confirm') return method === 'GET' ? confirm(url, env) : notAllowed();
  if (pathname === '/unsubscribe') {
    if (method === 'GET' || method === 'POST') return unsubscribe(url, env, method);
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

async function subscribe(request: Request, env: Env, ctx: ExecutionContext, origin: OriginInfo): Promise<Response> {
  // A browser on a site we do not know: refuse before doing any work.
  if (origin.origin && !origin.allowed) return json({ ok: false, error: 'Origin not allowed' }, 403);

  const parsed = await readSubscribeInput(request);
  const isForm = parsed?.isForm ?? false;
  const reply = (status: number, body: { ok: boolean; status?: string; message?: string; error?: string }) =>
    isForm ? formPage(env, status, body) : json(body, status);

  if (!parsed) return reply(400, { ok: false, error: 'Send JSON or a form with an email field.' });
  const { input } = parsed;

  // Honeypot: bots fill every field. Pretend it worked and do nothing.
  if (typeof input.company === 'string' && input.company.trim() !== '') {
    return reply(200, { ok: true, status: 'check_email', message: CHECK_EMAIL });
  }

  const email = normalizeEmail(input.email);
  if (!email) return reply(400, { ok: false, error: 'That email address does not look right.' });
  const source = optionalSlug(input.source);
  const tag = optionalSlug(input.tag);
  if (source === null || tag === null) return reply(400, { ok: false, error: 'Invalid source or tag.' });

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

  const now = nowIso();
  const existing = await env.DB.prepare('SELECT * FROM subscribers WHERE email = ?').bind(email).first<SubscriberRow>();

  if (existing?.status === 'active') {
    const tags = mergeTag(existing.tags_json, tag);
    if (tags !== existing.tags_json) {
      await env.DB.prepare('UPDATE subscribers SET tags_json = ? WHERE id = ?').bind(tags, existing.id).run();
    }
    return reply(200, { ok: true, status: 'already_active', message: 'You are already on the list. Noted your interest.' });
  }

  if (existing?.status === 'bounced') {
    // The address bounced before. Answer the same way so nobody can probe the list,
    // but do not send again: repeated bounces hurt delivery for everyone.
    return reply(200, { ok: true, status: 'check_email', message: CHECK_EMAIL });
  }

  const confirmToken = randomToken();
  const confirmHash = await sha256Hex(confirmToken);
  const expires = new Date(Date.now() + CONFIRM_TTL_MS).toISOString();

  if (existing) {
    // pending or unsubscribed: start a fresh confirmation.
    await env.DB.prepare(
      `UPDATE subscribers
         SET status = 'pending', tags_json = ?, confirm_token_hash = ?, confirm_expires_at = ?
       WHERE id = ?`,
    )
      .bind(mergeTag(existing.tags_json, tag), confirmHash, expires, existing.id)
      .run();
  } else {
    await env.DB.prepare(
      `INSERT INTO subscribers (email, status, source, tags_json, confirm_token_hash, confirm_expires_at, unsub_token, created_at)
       VALUES (?, 'pending', ?, ?, ?, ?, ?, ?)
       ON CONFLICT(email) DO UPDATE SET
         tags_json = excluded.tags_json,
         confirm_token_hash = excluded.confirm_token_hash,
         confirm_expires_at = excluded.confirm_expires_at
       WHERE subscribers.status = 'pending'`,
    )
      .bind(email, source ?? 'site', mergeTag('[]', tag), confirmHash, expires, randomToken(), now)
      .run();
  }

  const confirmUrl = `${env.PUBLIC_BASE_URL}/confirm?token=${encodeURIComponent(confirmToken)}`;
  const sent = await sendEmail(env, confirmEmail(env, email, confirmUrl));
  if (!sent.ok) {
    console.error('Confirm email failed', sent.status, JSON.stringify(sent.body));
    return reply(502, { ok: false, error: 'Could not send the confirmation email. Try again in a minute.' });
  }
  return reply(200, { ok: true, status: 'check_email', message: CHECK_EMAIL });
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
    const already = body.status === 'already_active';
    return html(
      page(env, {
        title: already ? 'Already subscribed' : 'Check your inbox',
        heading: already ? 'You are already on the list' : 'Check your inbox',
        body: already
          ? '<p>Noted your interest. Nothing else to do.</p>'
          : '<p>I sent you a link to confirm your email. It works for 48 hours.</p><p>No email after a few minutes? Check spam, or try again.</p>',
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

async function confirm(url: URL, env: Env): Promise<Response> {
  const token = url.searchParams.get('token') ?? '';
  const expired = () =>
    html(
      page(env, {
        title: 'Link expired',
        heading: 'This link expired or was already used',
        body: '<p>Confirm links work once and only for 48 hours. Sign up again on the site and I will send a fresh one.</p>',
      }),
      400,
    );
  if (!TOKEN_RE.test(token)) return expired();

  const hash = await sha256Hex(token);
  const now = nowIso();
  const row = await env.DB.prepare('SELECT * FROM subscribers WHERE confirm_token_hash = ? AND confirm_expires_at > ?')
    .bind(hash, now)
    .first<SubscriberRow>();
  if (!row) return expired();

  // Single use: the WHERE clause makes a second, racing click change nothing.
  const result = await env.DB.prepare(
    `UPDATE subscribers
       SET status = 'active', confirmed_at = ?, confirm_token_hash = NULL, confirm_expires_at = NULL, unsubscribed_at = NULL
     WHERE id = ? AND confirm_token_hash = ?`,
  )
    .bind(now, row.id, hash)
    .run();
  if ((result.meta.changes ?? 0) !== 1) return expired();

  const sent = await sendEmail(env, welcomeEmail(env, row.email, unsubscribeUrl(env, row.unsub_token)), `welcome/${row.id}/${now}`);
  if (!sent.ok) console.error('Welcome email failed', sent.status, JSON.stringify(sent.body));

  return html(
    page(env, {
      title: 'You are on the list',
      heading: 'You are on the list',
      body: '<p>Thanks for confirming. A short welcome note is on its way with three good places to start.</p><p>New field notes, benchmarks, and kit drops will land in your inbox. No weekly fluff.</p>',
    }),
  );
}

// ------------------------------------------------------------- unsubscribe

async function unsubscribe(url: URL, env: Env, method: string): Promise<Response> {
  const token = url.searchParams.get('token') ?? '';
  const invalid = () =>
    method === 'POST'
      ? json({ ok: false, error: 'Invalid unsubscribe link' }, 400)
      : html(
          page(env, {
            title: 'Link not recognised',
            heading: 'This unsubscribe link is not valid',
            body: `<p>Reply to any email from the list, or write to <a href="mailto:${escapeHtml(env.REPLY_TO)}">${escapeHtml(env.REPLY_TO)}</a>, and I will take you off by hand.</p>`,
          }),
          400,
        );
  if (!TOKEN_RE.test(token)) return invalid();

  const row = await env.DB.prepare('SELECT id, unsub_token, status FROM subscribers WHERE unsub_token = ?')
    .bind(token)
    .first<Pick<SubscriberRow, 'id' | 'unsub_token' | 'status'>>();
  if (!row || !(await safeEqual(row.unsub_token, token))) return invalid();

  if (row.status !== 'unsubscribed') {
    await env.DB.prepare(
      `UPDATE subscribers
         SET status = 'unsubscribed', unsubscribed_at = ?, confirm_token_hash = NULL, confirm_expires_at = NULL
       WHERE id = ?`,
    )
      .bind(nowIso(), row.id)
      .run();
  }

  if (method === 'POST') return json({ ok: true });
  return html(
    page(env, {
      title: 'Unsubscribed',
      heading: 'You are unsubscribed',
      body: '<p>You will not get any more emails from this list. Changed your mind? Sign up again on the site any time.</p>',
    }),
  );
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
  const [statusRows, tagRows, sourceRows, recent] = await Promise.all([
    env.DB.prepare('SELECT status, COUNT(*) AS n FROM subscribers GROUP BY status').all<{ status: string; n: number }>(),
    env.DB.prepare(
      `SELECT j.value AS tag, COUNT(*) AS n
         FROM subscribers s, json_each(s.tags_json) j
        WHERE s.status = 'active'
        GROUP BY j.value ORDER BY n DESC, tag`,
    ).all<{ tag: string; n: number }>(),
    env.DB.prepare(
      "SELECT source, COUNT(*) AS n FROM subscribers WHERE status = 'active' GROUP BY source ORDER BY n DESC, source",
    ).all<{ source: string; n: number }>(),
    env.DB.prepare('SELECT slug, subject, tag_filter, recipient_count, sent_at FROM broadcasts ORDER BY sent_at DESC, id DESC LIMIT 10').all(),
  ]);
  const byStatus: Record<string, number> = {};
  for (const row of statusRows.results) byStatus[row.status] = Number(row.n);
  const byTag: Record<string, number> = {};
  for (const row of tagRows.results) byTag[row.tag] = Number(row.n);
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
  tag?: string;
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
  if (errors.length) return json({ ok: false, error: errors.join('; ') }, 400);
  return {
    input: { slug, subject, text, html: typeof body.html === 'string' ? body.html : undefined, tag: tag ?? undefined },
    confirmSend: body.confirmSend,
  };
}

const RECIPIENT_WHERE = `status = 'active' AND (?1 IS NULL OR EXISTS (SELECT 1 FROM json_each(subscribers.tags_json) WHERE value = ?1))`;

async function broadcastPreview(request: Request, env: Env): Promise<Response> {
  const parsed = await readBroadcast(request);
  if (parsed instanceof Response) return parsed;
  const { input } = parsed;
  const [existing, count] = await Promise.all([
    env.DB.prepare('SELECT id FROM broadcasts WHERE slug = ?').bind(input.slug).first(),
    env.DB.prepare(`SELECT COUNT(*) AS n FROM subscribers WHERE ${RECIPIENT_WHERE}`).bind(input.tag ?? null).first<{ n: number }>(),
  ]);
  const sample = broadcastBodies(input, `${env.PUBLIC_BASE_URL}/unsubscribe?token=PREVIEW`);
  return json({
    ok: true,
    alreadySent: Boolean(existing),
    recipientCount: Number(count?.n ?? 0),
    subject: input.subject,
    tag: input.tag ?? null,
    previewText: sample.text,
    previewHtml: sample.html,
  });
}

async function broadcastSend(request: Request, env: Env): Promise<Response> {
  const parsed = await readBroadcast(request);
  if (parsed instanceof Response) return parsed;
  if (parsed.confirmSend !== true) return json({ ok: false, error: 'Set confirmSend: true to send.' }, 400);
  const { input } = parsed;
  if (!env.RESEND_API_KEY) return json({ ok: false, error: 'RESEND_API_KEY is not set' }, 503);

  const recipients = await env.DB.prepare(`SELECT id, email, unsub_token FROM subscribers WHERE ${RECIPIENT_WHERE} ORDER BY id`)
    .bind(input.tag ?? null)
    .all<Pick<SubscriberRow, 'id' | 'email' | 'unsub_token'>>();
  const list = recipients.results;
  if (list.length === 0) {
    return json({ ok: false, error: 'No active subscribers match. Nothing sent, and the slug is still free.' }, 400);
  }
  if (list.length > BATCH_SIZE * MAX_BATCHES) {
    return json({ ok: false, error: `Too many recipients for one run (${list.length}). Split the send by tag.` }, 413);
  }

  // Lock the slug first. UNIQUE(slug) makes a second send of the same slug fail here.
  try {
    await env.DB.prepare('INSERT INTO broadcasts (slug, subject, tag_filter, recipient_count, sent_at) VALUES (?, ?, ?, 0, ?)')
      .bind(input.slug, input.subject, input.tag ?? null, nowIso())
      .run();
  } catch (error) {
    if (/UNIQUE/i.test(String(error))) return json({ ok: false, error: `Broadcast "${input.slug}" was already sent.` }, 409);
    throw error;
  }

  let sent = 0;
  let failed = 0;
  for (let i = 0; i < list.length; i += BATCH_SIZE) {
    const chunk = list.slice(i, i + BATCH_SIZE);
    const emails = chunk.map((row) => broadcastEmail(env, input, row.email, unsubscribeUrl(env, row.unsub_token)));
    const result = await sendBatch(env, emails, `broadcast/${input.slug}/${i / BATCH_SIZE}`);
    if (result.ok) sent += chunk.length;
    else {
      failed += chunk.length;
      console.error('Broadcast batch failed', input.slug, i / BATCH_SIZE, result.status, JSON.stringify(result.body));
    }
  }

  await env.DB.prepare('UPDATE broadcasts SET recipient_count = ? WHERE slug = ?').bind(sent, input.slug).run();
  return json({ ok: failed === 0, sent, failed, slug: input.slug });
}

// Exported for tests.
export { parseTags };

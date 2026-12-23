import { afterEach, beforeEach, describe, expect, test } from 'bun:test';
import { sha256Hex } from '../src/util';
import { ADMIN_TOKEN, SITE_ORIGIN, admin, lastConfirmToken, row, setup, subscribeJson, type Harness } from './helpers';

let h: Harness;
beforeEach(() => {
  h = setup();
});
afterEach(() => h.restore());

async function activate(email: string, tag?: string, ip?: string) {
  const res = await subscribeJson(h, { email, source: 'home', ...(tag ? { tag } : {}) }, ip);
  expect(res.status).toBe(200);
  const confirmed = await h.request(`/confirm?token=${encodeURIComponent(lastConfirmToken(h))}`);
  expect(confirmed.status).toBe(200);
}

describe('health and CORS', () => {
  test('GET /health', async () => {
    const res = await h.request('/health');
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true });
  });

  test('preflight from an allowed origin reflects that exact origin', async () => {
    const res = await h.request('/subscribe', {
      method: 'OPTIONS',
      headers: { Origin: SITE_ORIGIN, 'Access-Control-Request-Method': 'POST' },
    });
    expect(res.status).toBe(204);
    expect(res.headers.get('Access-Control-Allow-Origin')).toBe(SITE_ORIGIN);
    expect(res.headers.get('Access-Control-Allow-Credentials')).toBeNull();
    expect(res.headers.get('Vary')).toContain('Origin');
  });

  test('preflight and POST from an unknown origin are refused', async () => {
    const pre = await h.request('/subscribe', { method: 'OPTIONS', headers: { Origin: 'https://evil.example' } });
    expect(pre.status).toBe(403);
    expect(pre.headers.get('Access-Control-Allow-Origin')).toBeNull();
    const res = await h.request('/subscribe', {
      method: 'POST',
      headers: { Origin: 'https://evil.example', 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'a@example.com' }),
    });
    expect(res.status).toBe(403);
    expect(row(h, 'a@example.com')).toBeNull();
  });
});

describe('POST /subscribe', () => {
  test('new address: pending row, hashed token, confirmation email', async () => {
    const res = await subscribeJson(h, { email: '  New.Person@Example.COM ', source: 'post:some-essay', tag: 'kit:ai-game-studio' });
    expect(res.status).toBe(200);
    expect(res.headers.get('Access-Control-Allow-Origin')).toBe(SITE_ORIGIN);
    expect(await res.json()).toEqual({ ok: true, status: 'check_email', message: 'Check your inbox to confirm your email.' });

    const r = row(h, 'new.person@example.com')!;
    expect(r.status).toBe('pending');
    expect(r.source).toBe('post:some-essay');
    expect(JSON.parse(r.tags_json)).toEqual(['kit:ai-game-studio']);
    expect(r.unsub_token).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(new Date(r.confirm_expires_at).getTime() - Date.now()).toBeGreaterThan(47 * 3600 * 1000);

    expect(h.calls).toHaveLength(1);
    const call = h.calls[0]!;
    expect(call.url).toBe('https://api.resend.com/emails');
    expect(call.headers.authorization).toBe('Bearer re_test_key');
    expect(call.body.from).toBe('Alex Yao <notes@alexyao.me>');
    expect(call.body.reply_to).toBe('hi@alexyao.me');
    expect(call.body.to).toEqual(['new.person@example.com']);
    const token = lastConfirmToken(h);
    expect(call.body.text).toContain(`https://list.ainekolabs.com/confirm?token=${token}`);
    // Only the hash is stored.
    expect(r.confirm_token_hash).toBe(await sha256Hex(token));
    expect(JSON.stringify(r)).not.toContain(token);
    expect(call.body.text).not.toContain('\u2014');
  });

  test('honeypot: fake success, no row, no email', async () => {
    const res = await subscribeJson(h, { email: 'bot@example.com', company: 'Acme Spam LLC' });
    expect(res.status).toBe(200);
    expect(((await res.json()) as any).status).toBe('check_email');
    expect(row(h, 'bot@example.com')).toBeNull();
    expect(h.calls).toHaveLength(0);
    expect(h.db.query('SELECT COUNT(*) AS n FROM rate_limits').get()).toEqual({ n: 0 });
  });

  test('rejects bad email, source, and tag', async () => {
    for (const email of ['nope', 'a@b', 'a@@example.com', '.a@example.com', 'a@example.c', `${'a'.repeat(65)}@example.com`, 42]) {
      const res = await subscribeJson(h, { email });
      expect(res.status).toBe(400);
    }
    expect((await subscribeJson(h, { email: 'ok@example.com', tag: 'Bad Tag!' })).status).toBe(400);
    expect((await subscribeJson(h, { email: 'ok@example.com', source: 'x'.repeat(65) })).status).toBe(400);
    expect(h.calls).toHaveLength(0);
  });

  test('rate limit: 3 per email per hour', async () => {
    for (let i = 0; i < 3; i++) expect((await subscribeJson(h, { email: 'same@example.com' }, `198.51.100.${i}`)).status).toBe(200);
    const res = await subscribeJson(h, { email: 'same@example.com' }, '198.51.100.99');
    expect(res.status).toBe(429);
    expect(h.calls).toHaveLength(3);
  });

  test('rate limit: 5 per IP per 15 minutes', async () => {
    for (let i = 0; i < 5; i++) expect((await subscribeJson(h, { email: `p${i}@example.com` })).status).toBe(200);
    expect((await subscribeJson(h, { email: 'p6@example.com' })).status).toBe(429);
    expect(row(h, 'p6@example.com')).toBeNull();
    // A different IP is not affected.
    expect((await subscribeJson(h, { email: 'p6@example.com' }, '192.0.2.50')).status).toBe(200);
  });

  test('expired rate-limit window resets the count', async () => {
    for (let i = 0; i < 5; i++) await subscribeJson(h, { email: `w${i}@example.com` });
    h.db.run('UPDATE rate_limits SET window_start = window_start - 1000');
    expect((await subscribeJson(h, { email: 'w9@example.com' })).status).toBe(200);
  });

  test('already active: merges the new tag, no new email, status kept', async () => {
    await activate('fan@example.com', 'kit:one');
    const before = h.calls.length;
    const res = await subscribeJson(h, { email: 'fan@example.com', tag: 'kit:two' }, '192.0.2.9');
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true, status: 'already_active', message: 'You are already on the list. Noted your interest.' });
    const r = row(h, 'fan@example.com')!;
    expect(r.status).toBe('active');
    expect(JSON.parse(r.tags_json)).toEqual(['kit:one', 'kit:two']);
    expect(h.calls.length).toBe(before);
  });

  test('pending again: fresh token replaces the old one', async () => {
    await subscribeJson(h, { email: 'twice@example.com' });
    const first = lastConfirmToken(h);
    await subscribeJson(h, { email: 'twice@example.com', tag: 'kit:x' }, '192.0.2.10');
    const second = lastConfirmToken(h);
    expect(second).not.toBe(first);
    expect((await h.request(`/confirm?token=${first}`)).status).toBe(400);
    expect((await h.request(`/confirm?token=${second}`)).status).toBe(200);
    expect(JSON.parse(row(h, 'twice@example.com')!.tags_json)).toEqual(['kit:x']);
  });

  test('form post without JS gets an HTML page', async () => {
    const res = await h.request('/subscribe', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded', Origin: SITE_ORIGIN },
      body: new URLSearchParams({ email: 'nojs@example.com', source: 'home', company: '' }).toString(),
    });
    expect(res.status).toBe(200);
    expect(res.headers.get('Content-Type')).toContain('text/html');
    expect(await res.text()).toContain('Check your inbox');
    expect(row(h, 'nojs@example.com')!.status).toBe('pending');
  });

  test('Resend failure returns 502', async () => {
    h.failNext(500);
    const res = await subscribeJson(h, { email: 'fail@example.com' });
    expect(res.status).toBe(502);
  });
});

describe('GET /confirm', () => {
  test('activates once, sends one welcome email with List-Unsubscribe headers', async () => {
    await subscribeJson(h, { email: 'reader@example.com', source: 'home' });
    const token = lastConfirmToken(h);

    const res = await h.request(`/confirm?token=${token}`);
    expect(res.status).toBe(200);
    expect(res.headers.get('Referrer-Policy')).toBe('no-referrer');
    const page = await res.text();
    expect(page).toContain('You are on the list');
    expect(page).toContain('#0a3fd8');
    expect(page).toContain('https://www.alexyao.me/');

    const r = row(h, 'reader@example.com')!;
    expect(r.status).toBe('active');
    expect(r.confirmed_at).toBeTruthy();
    expect(r.confirm_token_hash).toBeNull();
    expect(r.confirm_expires_at).toBeNull();

    const welcome = h.calls.at(-1)!;
    expect(h.calls).toHaveLength(2);
    const unsubUrl = `https://list.ainekolabs.com/unsubscribe?token=${r.unsub_token}`;
    expect(welcome.body.headers['List-Unsubscribe']).toBe(`<${unsubUrl}>`);
    expect(welcome.body.headers['List-Unsubscribe-Post']).toBe('List-Unsubscribe=One-Click');
    expect(welcome.body.text).toContain('Hit reply and tell me what you are building right now');
    expect(welcome.body.text).toContain('https://www.alexyao.me/posts/games-are-the-hardest-multimedia-benchmark-in-ai/');
    expect(welcome.body.text).toContain('Ricochet Arena');
    expect(welcome.body.text).toContain('Flood a School!');
    expect(welcome.body.text).toContain(unsubUrl);
    expect(welcome.body.text + welcome.body.html).not.toContain('\u2014');

    // Single use.
    const again = await h.request(`/confirm?token=${token}`);
    expect(again.status).toBe(400);
    expect(await again.text()).toContain('expired');
    expect(h.calls).toHaveLength(2);
  });

  test('expired, malformed, and unknown tokens get a 400 page', async () => {
    await subscribeJson(h, { email: 'late@example.com' });
    const token = lastConfirmToken(h);
    h.db.run("UPDATE subscribers SET confirm_expires_at = '2000-01-01T00:00:00.000Z'");
    expect((await h.request(`/confirm?token=${token}`)).status).toBe(400);
    expect((await h.request('/confirm?token=short')).status).toBe(400);
    expect((await h.request(`/confirm?token=${'A'.repeat(43)}`)).status).toBe(400);
    expect((await h.request('/confirm')).status).toBe(400);
    expect(row(h, 'late@example.com')!.status).toBe('pending');
  });
});

describe('unsubscribe', () => {
  test('GET shows a page and unsubscribes', async () => {
    await activate('leave@example.com');
    const { unsub_token } = row(h, 'leave@example.com')!;
    const res = await h.request(`/unsubscribe?token=${unsub_token}`);
    expect(res.status).toBe(200);
    expect(res.headers.get('Content-Type')).toContain('text/html');
    expect(await res.text()).toContain('You are unsubscribed');
    const r = row(h, 'leave@example.com')!;
    expect(r.status).toBe('unsubscribed');
    expect(r.unsubscribed_at).toBeTruthy();
  });

  test('POST one-click (RFC 8058) returns JSON 200 and is idempotent', async () => {
    await activate('oneclick@example.com');
    const { unsub_token } = row(h, 'oneclick@example.com')!;
    const init = {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: 'List-Unsubscribe=One-Click',
    };
    const res = await h.request(`/unsubscribe?token=${unsub_token}`, init);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true });
    expect(row(h, 'oneclick@example.com')!.status).toBe('unsubscribed');
    expect((await h.request(`/unsubscribe?token=${unsub_token}`, init)).status).toBe(200);
  });

  test('bad tokens are rejected', async () => {
    expect((await h.request(`/unsubscribe?token=${'B'.repeat(43)}`)).status).toBe(400);
    expect((await h.request('/unsubscribe?token=x', { method: 'POST' })).status).toBe(400);
  });

  test('an unsubscribed address can sign up again through a new confirmation', async () => {
    await activate('back@example.com');
    const { unsub_token } = row(h, 'back@example.com')!;
    await h.request(`/unsubscribe?token=${unsub_token}`, { method: 'POST' });
    const res = await subscribeJson(h, { email: 'back@example.com' }, '192.0.2.77');
    expect(((await res.json()) as any).status).toBe('check_email');
    expect(row(h, 'back@example.com')!.status).toBe('pending');
    expect((await h.request(`/confirm?token=${lastConfirmToken(h)}`)).status).toBe(200);
    const r = row(h, 'back@example.com')!;
    expect(r.status).toBe('active');
    expect(r.unsub_token).toBe(unsub_token);
    expect(r.unsubscribed_at).toBeNull();
  });
});

describe('admin API', () => {
  test('rejects missing and wrong tokens, 503 when the secret is unset', async () => {
    expect((await admin(h, '/admin/stats', undefined, null)).status).toBe(401);
    expect((await admin(h, '/admin/stats', undefined, 'wrong')).status).toBe(401);
    expect((await admin(h, '/admin/broadcast/send', { confirmSend: true }, 'wrong')).status).toBe(401);
    h.restore();
    h = setup({ LIST_ADMIN_TOKEN: undefined });
    expect((await admin(h, '/admin/stats')).status).toBe(503);
  });

  test('stats counts by status, tag, and source', async () => {
    await activate('s1@example.com', 'kit:a', '10.0.0.1');
    await activate('s2@example.com', 'kit:a', '10.0.0.2');
    await subscribeJson(h, { email: 's3@example.com', tag: 'kit:b' }, '10.0.0.3');
    const res = await admin(h, '/admin/stats');
    expect(res.status).toBe(200);
    const body = (await res.json()) as any;
    expect(body).toMatchObject({ total: 3, active: 2, pending: 1, unsubscribed: 0, byTag: { 'kit:a': 2 }, bySource: { home: 2 } });
    expect(body.recentBroadcasts).toEqual([]);
  });

  test('broadcast preview counts recipients and sends nothing', async () => {
    await activate('b1@example.com', 'kit:a', '10.0.1.1');
    await activate('b2@example.com', undefined, '10.0.1.2');
    await subscribeJson(h, { email: 'b3@example.com', tag: 'kit:a' }, '10.0.1.3'); // pending: not counted
    const callsBefore = h.calls.length;

    const all = (await (await admin(h, '/admin/broadcast/preview', { slug: 'first-note', subject: 'Hello', text: 'Body https://www.alexyao.me/' })).json()) as any;
    expect(all).toMatchObject({ ok: true, alreadySent: false, recipientCount: 2, subject: 'Hello' });
    expect(all.previewText).toContain('Unsubscribe: https://list.ainekolabs.com/unsubscribe?token=PREVIEW');
    expect(all.previewHtml).toContain('<a href="https://www.alexyao.me/"');

    const tagged = (await (await admin(h, '/admin/broadcast/preview', { slug: 'first-note', subject: 'Hello', text: 'x', tag: 'kit:a' })).json()) as any;
    expect(tagged.recipientCount).toBe(1);
    expect(h.calls.length).toBe(callsBefore);

    expect((await admin(h, '/admin/broadcast/preview', { slug: 'Bad Slug', subject: '', text: '' })).status).toBe(400);
  });

  test('broadcast send: needs confirmSend, sends per-subscriber headers, refuses duplicates', async () => {
    await activate('c1@example.com', 'kit:a', '10.0.2.1');
    await activate('c2@example.com', 'kit:a', '10.0.2.2');
    await activate('c3@example.com', undefined, '10.0.2.3');
    const payload = { slug: 'kit-a-live', subject: 'Kit A is live', text: 'It is here.', tag: 'kit:a' };

    const noConfirm = await admin(h, '/admin/broadcast/send', payload);
    expect(noConfirm.status).toBe(400);
    const falseConfirm = await admin(h, '/admin/broadcast/send', { ...payload, confirmSend: 'true' });
    expect(falseConfirm.status).toBe(400);

    const callsBefore = h.calls.length;
    const res = await admin(h, '/admin/broadcast/send', { ...payload, confirmSend: true });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true, sent: 2, failed: 0, slug: 'kit-a-live' });

    const batch = h.calls.slice(callsBefore);
    expect(batch).toHaveLength(1);
    expect(batch[0]!.url).toBe('https://api.resend.com/emails/batch');
    expect(batch[0]!.headers['idempotency-key']).toBe('broadcast/kit-a-live/0');
    const emails = batch[0]!.body as any[];
    expect(emails.map((e) => e.to[0]).sort()).toEqual(['c1@example.com', 'c2@example.com']);
    for (const email of emails) {
      const token = row(h, email.to[0])!.unsub_token;
      const url = `https://list.ainekolabs.com/unsubscribe?token=${token}`;
      expect(email.headers['List-Unsubscribe']).toBe(`<${url}>`);
      expect(email.headers['List-Unsubscribe-Post']).toBe('List-Unsubscribe=One-Click');
      expect(email.text).toContain(url);
      expect(email.html).toContain(url);
      expect(email.subject).toBe('Kit A is live');
    }

    const stored = h.db.query('SELECT * FROM broadcasts WHERE slug = ?').get('kit-a-live') as any;
    expect(stored.recipient_count).toBe(2);
    expect(stored.tag_filter).toBe('kit:a');

    const dup = await admin(h, '/admin/broadcast/send', { ...payload, confirmSend: true });
    expect(dup.status).toBe(409);
    expect(h.calls.length).toBe(callsBefore + 1);

    const preview = (await (await admin(h, '/admin/broadcast/preview', payload)).json()) as any;
    expect(preview.alreadySent).toBe(true);

    const stats = (await (await admin(h, '/admin/stats')).json()) as any;
    expect(stats.recentBroadcasts[0]).toMatchObject({ slug: 'kit-a-live', recipient_count: 2 });
  });

  test('unsubscribed and pending people never get a broadcast', async () => {
    await activate('stay@example.com', undefined, '10.0.3.1');
    await activate('gone@example.com', undefined, '10.0.3.2');
    await h.request(`/unsubscribe?token=${row(h, 'gone@example.com')!.unsub_token}`, { method: 'POST' });
    await subscribeJson(h, { email: 'maybe@example.com' }, '10.0.3.3');
    const before = h.calls.length;
    const res = await admin(h, '/admin/broadcast/send', { slug: 'n2', subject: 'S', text: 'T', confirmSend: true });
    expect(((await res.json()) as any).sent).toBe(1);
    expect((h.calls[before]!.body as any[]).map((e) => e.to[0])).toEqual(['stay@example.com']);
  });

  test('a send with no matching recipients is refused and keeps the slug free', async () => {
    const res = await admin(h, '/admin/broadcast/send', { slug: 'empty', subject: 'S', text: 'T', tag: 'kit:none', confirmSend: true });
    expect(res.status).toBe(400);
    expect(h.db.query('SELECT COUNT(*) AS n FROM broadcasts').get()).toEqual({ n: 0 });
    expect(h.calls).toHaveLength(0);
  });

  test('admin token comparison is not fooled by prefixes', async () => {
    expect((await admin(h, '/admin/stats', undefined, ADMIN_TOKEN.slice(0, -1))).status).toBe(401);
    expect((await admin(h, '/admin/stats', undefined, `${ADMIN_TOKEN}x`)).status).toBe(401);
    expect((await admin(h, '/admin/stats')).status).toBe(200);
  });
});

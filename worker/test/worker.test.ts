import { afterEach, beforeEach, describe, expect, test } from 'bun:test';
import { scopeLabel } from '../src/email';
import { canonicalTag, equivalentTags, sha256Hex } from '../src/util';
import {
  ADMIN_TOKEN,
  SITE_ORIGIN,
  admin,
  confirmPost,
  lastConfirmToken,
  postForm,
  row,
  seedActive,
  setup,
  subscribeJson,
  type Harness,
} from './helpers';

let h: Harness;
beforeEach(() => {
  h = setup();
});
afterEach(() => h.restore());

const CHECK = { ok: true, status: 'check_email', message: 'Check your inbox to confirm your email.' };

async function activate(email: string, tag?: string, ip?: string) {
  const res = await subscribeJson(h, { email, source: 'home', ...(tag ? { tag } : {}) }, ip);
  expect(res.status).toBe(200);
  const confirmed = await confirmPost(h, lastConfirmToken(h));
  expect(confirmed.status).toBe(200);
}

const tagsOf = (email: string) => JSON.parse(row(h, email)!.tags_json) as string[];
const welcomeCalls = () => h.calls.filter((c) => c.url.endsWith('/emails') && /^You're in/.test(c.body?.subject ?? ''));

describe('health and CORS', () => {
  test('GET /health checks D1 and reports config as booleans only', async () => {
    const res = await h.request('/health');
    expect(res.status).toBe(200);
    const body = await res.text();
    expect(JSON.parse(body)).toEqual({ ok: true, db: true, resendKey: true, adminToken: true });
    expect(body).not.toContain('re_test_key');
    expect(body).not.toContain(ADMIN_TOKEN);
  });

  test('GET /health reports missing secrets', async () => {
    h.restore();
    h = setup({ RESEND_API_KEY: undefined, LIST_ADMIN_TOKEN: undefined });
    const res = await h.request('/health');
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: false, db: true, resendKey: false, adminToken: false });
  });

  test('GET /health returns 503 when D1 or the migration is missing', async () => {
    h.db.run('DROP TABLE broadcast_deliveries');
    const res = await h.request('/health');
    expect(res.status).toBe(503);
    expect(await res.json()).toMatchObject({ ok: false, db: false });
    expect((await h.request('/health', { method: 'HEAD' })).status).toBe(503);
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
  test('new address: pending row, scope held as pending_tag, hashed token, confirmation email', async () => {
    const res = await subscribeJson(h, { email: '  New.Person@Example.COM ', source: 'post:some-essay', tag: 'product:ai-game-studio' });
    expect(res.status).toBe(200);
    expect(res.headers.get('Access-Control-Allow-Origin')).toBe(SITE_ORIGIN);
    expect(await res.json()).toEqual(CHECK);

    const r = row(h, 'new.person@example.com')!;
    expect(r.status).toBe('pending');
    expect(r.source).toBe('post:some-essay');
    expect(JSON.parse(r.tags_json)).toEqual([]);
    expect(r.pending_tag).toBe('product:ai-game-studio');
    expect(r.unsub_token).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(new Date(r.confirm_expires_at).getTime() - Date.now()).toBeGreaterThan(47 * 3600 * 1000);

    expect(h.calls).toHaveLength(1);
    const call = h.calls[0]!;
    expect(call.url).toBe('https://api.resend.com/emails');
    expect(call.headers.authorization).toBe('Bearer re_test_key');
    expect(call.body.from).toBe('Alex Yao <notes@alexyao.me>');
    expect(call.body.reply_to).toBe('hi@alexyao.me');
    expect(call.body.to).toEqual(['new.person@example.com']);
    expect(call.body.text).toContain('the ai game studio from Alex Yao');
    expect(call.body.text).not.toContain('new posts');
    const token = lastConfirmToken(h);
    expect(call.body.text).toContain(`https://list.ainekolabs.com/confirm?token=${token}`);
    // Only the hash is stored.
    expect(r.confirm_token_hash).toBe(await sha256Hex(token));
    expect(JSON.stringify(r)).not.toContain(token);
    expect(call.body.text).not.toContain('\u2014');
  });

  test('no tag means the newsletter scope', async () => {
    await subscribeJson(h, { email: 'plain@example.com' });
    expect(row(h, 'plain@example.com')!.pending_tag).toBe('newsletter');
    expect(h.calls[0]!.body.text).toContain('new posts');
  });

  test('honeypot: fake success, no row, no email', async () => {
    const res = await subscribeJson(h, { email: 'bot@example.com', company: 'Acme Spam LLC' });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual(CHECK);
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
    h.db.run("UPDATE rate_limits SET window_start = window_start - 1000 WHERE bucket LIKE 'sub-%'");
    expect((await subscribeJson(h, { email: 'w9@example.com' })).status).toBe(200);
  });

  test('the same answer for new, pending, active, unsubscribed, and bounced addresses', async () => {
    await activate('active@example.com', undefined, '10.9.0.1');
    await activate('gone@example.com', undefined, '10.9.0.2');
    await postForm(h, '/unsubscribe', { token: row(h, 'gone@example.com')!.unsub_token, confirm: '1' });
    await subscribeJson(h, { email: 'pending@example.com' }, '10.9.0.3');
    h.db.run(
      "INSERT INTO subscribers (email, status, unsub_token, created_at) VALUES ('bounced@example.com', 'bounced', 'BBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBB', '2026-01-01')",
    );
    const answers = [];
    for (const [i, email] of ['new@example.com', 'pending@example.com', 'active@example.com', 'gone@example.com', 'bounced@example.com'].entries()) {
      const res = await subscribeJson(h, { email }, `10.9.1.${i}`);
      answers.push({ status: res.status, body: await res.json() });
    }
    for (const answer of answers) expect(answer).toEqual({ status: 200, body: CHECK });
  });

  test('active subscriber with the same scope: same answer, no new email, nothing changes', async () => {
    await activate('fan@example.com', 'product:one');
    const before = h.calls.length;
    const snapshot = row(h, 'fan@example.com');
    const res = await subscribeJson(h, { email: 'fan@example.com', tag: 'product:one' }, '192.0.2.9');
    expect(await res.json()).toEqual(CHECK);
    expect(h.calls.length).toBe(before);
    expect(row(h, 'fan@example.com')).toEqual(snapshot);
  });

  test('active subscriber asking for a new scope: same answer, tag held until POST /confirm', async () => {
    await activate('fan@example.com', 'product:one');
    const res = await subscribeJson(h, { email: 'fan@example.com', tag: 'product:two' }, '192.0.2.9');
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual(CHECK);
    let r = row(h, 'fan@example.com')!;
    expect(r.status).toBe('active');
    expect(JSON.parse(r.tags_json)).toEqual(['product:one']);
    expect(r.pending_tag).toBe('product:two');

    const token = lastConfirmToken(h);
    expect((await h.request(`/confirm?token=${token}`)).status).toBe(200);
    expect(tagsOf('fan@example.com')).toEqual(['product:one']); // GET changes nothing

    expect((await confirmPost(h, token)).status).toBe(200);
    r = row(h, 'fan@example.com')!;
    expect(r.status).toBe('active');
    expect(JSON.parse(r.tags_json)).toEqual(['product:one', 'product:two']);
    expect(r.pending_tag).toBeNull();
    expect(r.confirm_token_hash).toBeNull();
  });

  test('pending again: fresh token replaces the old one, and the newest scope replaces the old one', async () => {
    await subscribeJson(h, { email: 'twice@example.com' });
    const first = lastConfirmToken(h);
    await subscribeJson(h, { email: 'twice@example.com', tag: 'product:x' }, '192.0.2.10');
    const second = lastConfirmToken(h);
    expect(second).not.toBe(first);
    expect((await confirmPost(h, first)).status).toBe(400);
    expect((await confirmPost(h, second)).status).toBe(200);
    expect(tagsOf('twice@example.com')).toEqual(['product:x']);
  });

  test('form post without JS gets an HTML page', async () => {
    const res = await h.request('/subscribe', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded', Origin: SITE_ORIGIN },
      body: new URLSearchParams({ email: 'nojs@example.com', source: 'home', tag: 'newsletter', company: '' }).toString(),
    });
    expect(res.status).toBe(200);
    expect(res.headers.get('Content-Type')).toContain('text/html');
    expect(await res.text()).toContain('Check your inbox');
    expect(row(h, 'nojs@example.com')!.status).toBe('pending');
  });

  test('Resend failure returns 502 and stores no token', async () => {
    h.failNext(500);
    const res = await subscribeJson(h, { email: 'fail@example.com' });
    expect(res.status).toBe(502);
    expect(row(h, 'fail@example.com')).toBeNull();
  });

  test('a failed resend keeps the token the reader already has', async () => {
    await subscribeJson(h, { email: 'keep@example.com' });
    const token = lastConfirmToken(h);
    h.failNext(500);
    expect((await subscribeJson(h, { email: 'keep@example.com' }, '192.0.2.11')).status).toBe(502);
    expect((await confirmPost(h, token)).status).toBe(200);
  });

  test('daily confirmation budget: excess sends are refused for every address alike', async () => {
    h.restore();
    h = setup({ DAILY_CONFIRM_CAP: '2' });
    expect((await subscribeJson(h, { email: 'one@example.com' }, '10.1.0.1')).status).toBe(200);
    expect((await subscribeJson(h, { email: 'two@example.com' }, '10.1.0.2')).status).toBe(200);
    const over = await subscribeJson(h, { email: 'three@example.com' }, '10.1.0.3');
    expect(over.status).toBe(503);
    expect(((await over.json()) as any).error).toContain('paused');
    expect(row(h, 'three@example.com')).toBeNull();
    // An address that would not even need an email gets the same refusal, so the cap leaks nothing.
    seedActive(h, 1, ['newsletter'], 'member');
    expect((await subscribeJson(h, { email: 'member0@example.com' }, '10.1.0.4')).status).toBe(503);
    expect(h.calls).toHaveLength(2);
    const bucket = `global:confirm:${new Date().toISOString().slice(0, 10)}`;
    expect(h.db.query('SELECT count FROM rate_limits WHERE bucket = ?').get(bucket)).toEqual({ count: 2 });
  });

  test('DAILY_CONFIRM_CAP defaults to 60 when unset or invalid', async () => {
    const { dailyConfirmCap } = await import('../src/index');
    expect(dailyConfirmCap({ ...h.env, DAILY_CONFIRM_CAP: undefined })).toBe(60);
    expect(dailyConfirmCap({ ...h.env, DAILY_CONFIRM_CAP: 'lots' })).toBe(60);
    expect(dailyConfirmCap({ ...h.env, DAILY_CONFIRM_CAP: '5' })).toBe(5);
  });
});

describe('confirm', () => {
  test('GET shows a confirm button and changes nothing', async () => {
    await subscribeJson(h, { email: 'reader@example.com', source: 'home' });
    const token = lastConfirmToken(h);
    const before = row(h, 'reader@example.com');
    for (let i = 0; i < 3; i++) {
      const res = await h.request(`/confirm?token=${token}`);
      expect(res.status).toBe(200);
      const page = await res.text();
      expect(page).toContain('<form method="post" action="/confirm">');
      expect(page).toContain(`<input type="hidden" name="token" value="${token}">`);
      expect(page).toContain('Confirm subscription');
    }
    expect(row(h, 'reader@example.com')).toEqual(before);
    expect(h.calls).toHaveLength(1);
  });

  test('POST activates once and sends one welcome email with List-Unsubscribe headers', async () => {
    await subscribeJson(h, { email: 'reader@example.com', source: 'home', tag: 'newsletter' });
    const token = lastConfirmToken(h);

    const res = await confirmPost(h, token);
    expect(res.status).toBe(200);
    expect(res.headers.get('Referrer-Policy')).toBe('no-referrer');
    const page = await res.text();
    expect(page).toContain('You are on the list');
    expect(page).toContain('Check your inbox for a welcome note');
    expect(page).toContain('#0a3fd8');
    expect(page).toContain('https://www.alexyao.me/');

    const r = row(h, 'reader@example.com')!;
    expect(r.status).toBe('active');
    expect(JSON.parse(r.tags_json)).toEqual(['newsletter']);
    expect(r.confirmed_at).toBeTruthy();
    expect(r.welcomed_at).toBeTruthy();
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

    // Single use, by POST or GET.
    const again = await confirmPost(h, token);
    expect(again.status).toBe(400);
    expect(await again.text()).toContain('expired');
    expect((await h.request(`/confirm?token=${token}`)).status).toBe(400);
    expect(h.calls).toHaveLength(2);
  });

  test('POST also takes the token from the query string', async () => {
    await subscribeJson(h, { email: 'q@example.com' });
    const res = await h.request(`/confirm?token=${lastConfirmToken(h)}`, { method: 'POST' });
    expect(res.status).toBe(200);
    expect(row(h, 'q@example.com')!.status).toBe('active');
  });

  test('no welcome promise on the page when Resend refuses the welcome email', async () => {
    await subscribeJson(h, { email: 'nowelcome@example.com' });
    h.failNext(500);
    const res = await confirmPost(h, lastConfirmToken(h));
    expect(res.status).toBe(200);
    const page = await res.text();
    expect(page).toContain('You are on the list');
    expect(page).not.toContain('welcome note');
    const r = row(h, 'nowelcome@example.com')!;
    expect(r.status).toBe('active');
    expect(r.welcomed_at).toBeNull();
  });

  test('product waitlist confirm: no newsletter welcome; joining the newsletter later sends it once', async () => {
    await subscribeJson(h, { email: 'waitfan@example.com', tag: 'product:ai-game-studio' });
    const res = await confirmPost(h, lastConfirmToken(h));
    expect(res.status).toBe(200);
    const page = await res.text();
    expect(page).toContain('You are on the waitlist');
    expect(page).not.toContain('new posts');
    expect(welcomeCalls()).toHaveLength(0);
    expect(tagsOf('waitfan@example.com')).toEqual(['product:ai-game-studio']);

    await subscribeJson(h, { email: 'waitfan@example.com', tag: 'newsletter' }, '192.0.2.20');
    expect(await (await confirmPost(h, lastConfirmToken(h))).text()).toContain('welcome note');
    expect(welcomeCalls()).toHaveLength(1);
    expect(tagsOf('waitfan@example.com')).toEqual(['product:ai-game-studio', 'newsletter']);

    // Unsubscribe and come back: consent starts over, and the welcome is not sent twice.
    await postForm(h, '/unsubscribe', { token: row(h, 'waitfan@example.com')!.unsub_token, confirm: '1' });
    await subscribeJson(h, { email: 'waitfan@example.com', tag: 'newsletter' }, '192.0.2.21');
    expect(tagsOf('waitfan@example.com')).toEqual([]);
    const back = await (await confirmPost(h, lastConfirmToken(h))).text();
    expect(back).not.toContain('welcome note');
    expect(welcomeCalls()).toHaveLength(1);
    expect(tagsOf('waitfan@example.com')).toEqual(['newsletter']);
  });

  test('store index scope confirms to the store list', async () => {
    await subscribeJson(h, { email: 'allstore@example.com', tag: 'store' });
    const page = await (await confirmPost(h, lastConfirmToken(h))).text();
    expect(page).toContain('You are on the store list');
    expect(welcomeCalls()).toHaveLength(0);
  });

  test('expired, malformed, and unknown tokens get a 400 page on GET and POST', async () => {
    await subscribeJson(h, { email: 'late@example.com' });
    const token = lastConfirmToken(h);
    h.db.run("UPDATE subscribers SET confirm_expires_at = '2000-01-01T00:00:00.000Z'");
    expect((await h.request(`/confirm?token=${token}`)).status).toBe(400);
    expect((await confirmPost(h, token)).status).toBe(400);
    expect((await h.request('/confirm?token=short')).status).toBe(400);
    expect((await confirmPost(h, 'short')).status).toBe(400);
    expect((await h.request(`/confirm?token=${'A'.repeat(43)}`)).status).toBe(400);
    expect((await h.request('/confirm')).status).toBe(400);
    expect((await h.request('/confirm', { method: 'POST' })).status).toBe(400);
    expect(row(h, 'late@example.com')!.status).toBe('pending');
  });
});

describe('unsubscribe', () => {
  test('GET shows a confirm button and changes nothing', async () => {
    await activate('leave@example.com');
    const { unsub_token } = row(h, 'leave@example.com')!;
    const res = await h.request(`/unsubscribe?token=${unsub_token}`);
    expect(res.status).toBe(200);
    expect(res.headers.get('Content-Type')).toContain('text/html');
    const page = await res.text();
    expect(page).toContain('<form method="post" action="/unsubscribe">');
    expect(page).toContain(`<input type="hidden" name="token" value="${unsub_token}">`);
    expect(page).toContain('<input type="hidden" name="confirm" value="1">');
    expect(page).toContain('Confirm unsubscribe');
    expect(row(h, 'leave@example.com')!.status).toBe('active');
  });

  test('POST with confirm=1 (the button) unsubscribes and shows a page', async () => {
    await activate('leave@example.com');
    const { unsub_token } = row(h, 'leave@example.com')!;
    const res = await postForm(h, '/unsubscribe', { token: unsub_token, confirm: '1' });
    expect(res.status).toBe(200);
    expect(res.headers.get('Content-Type')).toContain('text/html');
    expect(await res.text()).toContain('You are unsubscribed');
    const r = row(h, 'leave@example.com')!;
    expect(r.status).toBe('unsubscribed');
    expect(r.unsubscribed_at).toBeTruthy();
    // GET afterwards just says so.
    expect(await (await h.request(`/unsubscribe?token=${unsub_token}`)).text()).toContain('You are unsubscribed');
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

  test('one-click also works as multipart/form-data', async () => {
    await activate('multi@example.com');
    const form = new FormData();
    form.set('List-Unsubscribe', 'One-Click');
    const res = await h.request(`/unsubscribe?token=${row(h, 'multi@example.com')!.unsub_token}`, { method: 'POST', body: form });
    expect(res.status).toBe(200);
    expect(row(h, 'multi@example.com')!.status).toBe('unsubscribed');
  });

  test('a bare POST with neither one-click nor confirm=1 is refused', async () => {
    await activate('stay@example.com');
    const { unsub_token } = row(h, 'stay@example.com')!;
    expect((await h.request(`/unsubscribe?token=${unsub_token}`, { method: 'POST' })).status).toBe(400);
    expect((await postForm(h, '/unsubscribe', { token: unsub_token })).status).toBe(400);
    expect((await postForm(h, '/unsubscribe', { token: unsub_token, confirm: 'yes' })).status).toBe(400);
    expect(row(h, 'stay@example.com')!.status).toBe('active');
  });

  test('bad tokens are rejected', async () => {
    expect((await h.request(`/unsubscribe?token=${'B'.repeat(43)}`)).status).toBe(400);
    expect((await postForm(h, '/unsubscribe?token=x', { 'List-Unsubscribe': 'One-Click' })).status).toBe(400);
    expect((await postForm(h, '/unsubscribe', { token: 'B'.repeat(43), confirm: '1' })).status).toBe(400);
  });

  test('an unsubscribed address can sign up again through a new confirmation', async () => {
    await activate('back@example.com');
    const { unsub_token } = row(h, 'back@example.com')!;
    await postForm(h, `/unsubscribe?token=${unsub_token}`, { 'List-Unsubscribe': 'One-Click' });
    const res = await subscribeJson(h, { email: 'back@example.com' }, '192.0.2.77');
    expect(await res.json()).toEqual(CHECK);
    expect(row(h, 'back@example.com')!.status).toBe('pending');
    expect((await confirmPost(h, lastConfirmToken(h))).status).toBe(200);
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

  test('stats counts by status, confirmed tag, and source', async () => {
    await activate('s1@example.com', 'product:a', '10.0.0.1');
    await activate('s2@example.com', 'product:a', '10.0.0.2');
    await subscribeJson(h, { email: 's3@example.com', tag: 'product:b' }, '10.0.0.3');
    const res = await admin(h, '/admin/stats');
    expect(res.status).toBe(200);
    const body = (await res.json()) as any;
    expect(body).toMatchObject({ total: 3, active: 2, pending: 1, unsubscribed: 0, byTag: { 'product:a': 2 }, bySource: { home: 2 } });
    expect(body.recentBroadcasts).toEqual([]);
  });

  test('preview: newsletter by default, product waitlists only by tag, everyone only with all: true', async () => {
    await activate('news@example.com', 'newsletter', '10.0.1.1');
    await activate('wait@example.com', 'product:a', '10.0.1.2');
    await subscribeJson(h, { email: 'pending@example.com', tag: 'product:a' }, '10.0.1.3'); // pending: not counted
    const callsBefore = h.calls.length;
    const base = { slug: 'first-note', subject: 'Hello', text: 'Body https://www.alexyao.me/' };

    const news = (await (await admin(h, '/admin/broadcast/preview', base)).json()) as any;
    expect(news).toMatchObject({ ok: true, audience: 'newsletter', tag: 'newsletter', alreadySent: false, recipientCount: 1, subject: 'Hello' });
    expect(news.previewText).toContain('Unsubscribe: https://list.ainekolabs.com/unsubscribe?token=PREVIEW');
    expect(news.previewHtml).toContain('<a href="https://www.alexyao.me/"');

    const product = (await (await admin(h, '/admin/broadcast/preview', { ...base, tag: 'product:a' })).json()) as any;
    expect(product).toMatchObject({ audience: 'product:a', recipientCount: 1 });
    const all = (await (await admin(h, '/admin/broadcast/preview', { ...base, all: true })).json()) as any;
    expect(all).toMatchObject({ audience: 'all', tag: null, recipientCount: 2 });
    expect(h.calls.length).toBe(callsBefore);

    expect((await admin(h, '/admin/broadcast/preview', { ...base, all: true, tag: 'product:a' })).status).toBe(400);
    expect((await admin(h, '/admin/broadcast/preview', { ...base, all: 'yes' })).status).toBe(400);
    expect((await admin(h, '/admin/broadcast/preview', { slug: 'Bad Slug', subject: '', text: '' })).status).toBe(400);
  });

  test('a default send never reaches waitlist-only subscribers; a product tag send does', async () => {
    await activate('news@example.com', 'newsletter', '10.0.4.1');
    await activate('wait@example.com', 'product:a', '10.0.4.2');
    let before = h.calls.length;
    const res = await admin(h, '/admin/broadcast/send', { slug: 'essay-1', subject: 'New essay', text: 'Read it.', confirmSend: true });
    expect(await res.json()).toMatchObject({ ok: true, audience: 'newsletter', sent: 1, status: 'sent' });
    expect((h.calls[before]!.body as any[]).map((e) => e.to[0])).toEqual(['news@example.com']);

    before = h.calls.length;
    const product = await admin(h, '/admin/broadcast/send', { slug: 'product-a-live', subject: 'Product A', text: 'Live.', tag: 'product:a', confirmSend: true });
    expect(await product.json()).toMatchObject({ ok: true, audience: 'product:a', sent: 1 });
    expect((h.calls[before]!.body as any[]).map((e) => e.to[0])).toEqual(['wait@example.com']);
  });

  test('broadcast send: needs confirmSend, sends per-subscriber headers, refuses duplicates', async () => {
    await activate('c1@example.com', 'product:a', '10.0.2.1');
    await activate('c2@example.com', 'product:a', '10.0.2.2');
    await activate('c3@example.com', undefined, '10.0.2.3');
    const payload = { slug: 'product-a-live', subject: 'Product A is live', text: 'It is here.', tag: 'product:a' };

    expect((await admin(h, '/admin/broadcast/send', payload)).status).toBe(400);
    expect((await admin(h, '/admin/broadcast/send', { ...payload, confirmSend: 'true' })).status).toBe(400);

    const callsBefore = h.calls.length;
    const res = await admin(h, '/admin/broadcast/send', { ...payload, confirmSend: true });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      ok: true,
      slug: 'product-a-live',
      audience: 'product:a',
      status: 'sent',
      resumed: false,
      sent: 2,
      failed: 0,
      remaining: 0,
      delivered: 2,
    });

    const batch = h.calls.slice(callsBefore);
    expect(batch).toHaveLength(1);
    expect(batch[0]!.url).toBe('https://api.resend.com/emails/batch');
    expect(batch[0]!.headers['idempotency-key']).toMatch(/^broadcast\/product-a-live\/[0-9a-f]{32}$/);
    const emails = batch[0]!.body as any[];
    expect(emails.map((e) => e.to[0]).sort()).toEqual(['c1@example.com', 'c2@example.com']);
    for (const email of emails) {
      const token = row(h, email.to[0])!.unsub_token;
      const url = `https://list.ainekolabs.com/unsubscribe?token=${token}`;
      expect(email.headers['List-Unsubscribe']).toBe(`<${url}>`);
      expect(email.headers['List-Unsubscribe-Post']).toBe('List-Unsubscribe=One-Click');
      expect(email.text).toContain(url);
      expect(email.html).toContain(url);
      expect(email.subject).toBe('Product A is live');
    }

    const stored = h.db.query('SELECT * FROM broadcasts WHERE slug = ?').get('product-a-live') as any;
    expect(stored).toMatchObject({ recipient_count: 2, tag_filter: 'product:a', status: 'sent' });
    expect(stored.sent_at).toBeTruthy();

    const dup = await admin(h, '/admin/broadcast/send', { ...payload, confirmSend: true });
    expect(dup.status).toBe(409);
    expect(h.calls.length).toBe(callsBefore + 1);

    const preview = (await (await admin(h, '/admin/broadcast/preview', payload)).json()) as any;
    expect(preview.alreadySent).toBe(true);

    const stats = (await (await admin(h, '/admin/stats')).json()) as any;
    expect(stats.recentBroadcasts[0]).toMatchObject({ slug: 'product-a-live', recipient_count: 2, status: 'sent' });
  });

  test('a part-failed broadcast resumes without resending to anyone who got it', async () => {
    const emails = seedActive(h, 250);
    const payload = { slug: 'big-note', subject: 'Big note', text: 'Hello all.', confirmSend: true };
    h.onResend = (_call, index) => (index === 1 ? 500 : undefined); // second batch fails

    const first = (await (await admin(h, '/admin/broadcast/send', payload)).json()) as any;
    expect(first).toMatchObject({ ok: false, status: 'sending', resumed: false, sent: 150, failed: 100, remaining: 100, delivered: 150 });
    const broadcast = h.db.query('SELECT status, sent_at, recipient_count FROM broadcasts WHERE slug = ?').get('big-note') as any;
    expect(broadcast).toEqual({ status: 'sending', sent_at: null, recipient_count: 150 });
    const okFirstRun = new Set([0, 2].flatMap((i) => (h.calls[i]!.body as any[]).map((e) => e.to[0])));
    const failedRun = (h.calls[1]!.body as any[]).map((e) => e.to[0]);
    expect(okFirstRun.size).toBe(150);
    expect(h.db.query("SELECT COUNT(*) AS n FROM broadcast_deliveries WHERE status = 'failed'").get()).toEqual({ n: 100 });

    const preview = (await (await admin(h, '/admin/broadcast/preview', payload)).json()) as any;
    expect(preview).toMatchObject({ broadcastStatus: 'sending', alreadySent: false, recipientCount: 250, remainingCount: 100 });

    // A different draft cannot hijack the part-sent slug.
    expect((await admin(h, '/admin/broadcast/send', { ...payload, subject: 'Other' })).status).toBe(409);
    expect((await admin(h, '/admin/broadcast/send', { ...payload, tag: 'product:a' })).status).toBe(409);

    h.onResend = null;
    const before = h.calls.length;
    const second = (await (await admin(h, '/admin/broadcast/send', payload)).json()) as any;
    expect(second).toMatchObject({ ok: true, status: 'sent', resumed: true, sent: 100, failed: 0, remaining: 0, delivered: 250 });
    const resent = h.calls.slice(before).flatMap((c) => (c.body as any[]).map((e) => e.to[0]));
    expect(resent.sort()).toEqual([...failedRun].sort());
    for (const email of resent) expect(okFirstRun.has(email)).toBe(false);
    // Same recipients, same idempotency key as the failed attempt.
    expect(h.calls[before]!.headers['idempotency-key']).toBe(h.calls[1]!.headers['idempotency-key']);

    expect(new Set([...okFirstRun, ...resent]).size).toBe(emails.length);
    expect(h.db.query('SELECT status, recipient_count FROM broadcasts WHERE slug = ?').get('big-note')).toEqual({ status: 'sent', recipient_count: 250 });
    expect((await admin(h, '/admin/broadcast/send', payload)).status).toBe(409);
  });

  test('someone who unsubscribes mid-broadcast is skipped by later batches', async () => {
    seedActive(h, 150);
    const leaver = 'seed120@example.com';
    h.onResend = (_call, index) => {
      if (index === 0) h.db.run("UPDATE subscribers SET status = 'unsubscribed' WHERE email = ?", [leaver]);
    };
    const res = (await (await admin(h, '/admin/broadcast/send', { slug: 'mid', subject: 'S', text: 'T', confirmSend: true })).json()) as any;
    expect(res).toMatchObject({ ok: true, status: 'sent', sent: 149, remaining: 0, delivered: 149 });
    const recipients = h.calls.flatMap((c) => (c.body as any[]).map((e) => e.to[0]));
    expect(recipients).toHaveLength(149);
    expect(recipients).not.toContain(leaver);
  });

  test('a large list finishes over several calls', async () => {
    const { MAX_BATCHES, BATCH_SIZE } = await import('../src/index');
    seedActive(h, MAX_BATCHES * BATCH_SIZE + 5);
    const payload = { slug: 'huge', subject: 'S', text: 'T', confirmSend: true };
    const first = (await (await admin(h, '/admin/broadcast/send', payload)).json()) as any;
    expect(first).toMatchObject({ ok: false, status: 'sending', sent: MAX_BATCHES * BATCH_SIZE, failed: 0, remaining: 5 });
    const second = (await (await admin(h, '/admin/broadcast/send', payload)).json()) as any;
    expect(second).toMatchObject({ ok: true, status: 'sent', resumed: true, sent: 5, remaining: 0 });
  });

  test('unsubscribed and pending people never get a broadcast', async () => {
    await activate('stay@example.com', undefined, '10.0.3.1');
    await activate('gone@example.com', undefined, '10.0.3.2');
    await postForm(h, `/unsubscribe?token=${row(h, 'gone@example.com')!.unsub_token}`, { 'List-Unsubscribe': 'One-Click' });
    await subscribeJson(h, { email: 'maybe@example.com' }, '10.0.3.3');
    const before = h.calls.length;
    const res = await admin(h, '/admin/broadcast/send', { slug: 'n2', subject: 'S', text: 'T', confirmSend: true });
    expect(((await res.json()) as any).sent).toBe(1);
    expect((h.calls[before]!.body as any[]).map((e) => e.to[0])).toEqual(['stay@example.com']);
  });

  test('a send with no matching recipients is refused and keeps the slug free', async () => {
    const res = await admin(h, '/admin/broadcast/send', { slug: 'empty', subject: 'S', text: 'T', tag: 'product:none', confirmSend: true });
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

describe('legacy kits and kit:<slug> scopes', () => {
  const recipients = (call: { body: any }) => (call.body as any[]).map((e) => e.to[0]).sort();

  test('old names map to store names, including the three renamed slugs', () => {
    expect(canonicalTag('kits')).toBe('store');
    expect(canonicalTag('kit:ai-game-studio-kit')).toBe('product:ai-game-studio-setup');
    expect(canonicalTag('kit:roblox-drop-playbook')).toBe('product:roblox-validation-system');
    expect(canonicalTag('kit:personal-agent-os-blueprint')).toBe('product:personal-agent-os-setup');
    expect(canonicalTag('kit:other')).toBe('product:other');
    expect(canonicalTag('kit:constructor')).toBe('product:constructor');
    for (const tag of ['newsletter', 'store', 'product:other', 'beta']) expect(canonicalTag(tag)).toBe(tag);

    expect(equivalentTags('store')).toEqual(['store', 'kits']);
    expect(equivalentTags('newsletter')).toEqual(['newsletter']);
    const setup = ['product:ai-game-studio-setup', 'kit:ai-game-studio-setup', 'kit:ai-game-studio-kit'];
    expect(equivalentTags('product:ai-game-studio-setup')).toEqual(setup);
    expect(equivalentTags('kit:ai-game-studio-kit')).toEqual(setup);
  });

  test('scope wording is the same for old and new names', () => {
    expect(scopeLabel('kits')).toBe(scopeLabel('store'));
    expect(scopeLabel('kit:roblox-drop-playbook')).toBe('one note when the roblox validation system from Alex Yao goes live');
    for (const tag of [null, 'newsletter', 'kits', 'kit:roblox-drop-playbook', 'store']) expect(scopeLabel(tag)).not.toMatch(/\bkits?\b|\bdrops?\b|\u2014/i);
  });

  test('a confirm link sent before the move still works and shows store wording', async () => {
    await subscribeJson(h, { email: 'index@example.com', tag: 'kits' }, '10.1.0.1');
    expect(await (await confirmPost(h, lastConfirmToken(h))).text()).toContain('You are on the store list');
    expect(tagsOf('index@example.com')).toEqual(['kits']);

    await subscribeJson(h, { email: 'one@example.com', tag: 'kit:ai-game-studio-kit' }, '10.1.0.2');
    const page = await (await confirmPost(h, lastConfirmToken(h))).text();
    expect(page).toContain('You are on the waitlist');
    expect(page).toContain('ai game studio setup');
    expect(tagsOf('one@example.com')).toEqual(['kit:ai-game-studio-kit']);
    expect(welcomeCalls()).toHaveLength(0);
  });

  test('someone confirmed under an old name is not asked to confirm the new one', async () => {
    await activate('index@example.com', 'kits', '10.1.1.1');
    await activate('one@example.com', 'kit:ai-game-studio-kit', '10.1.1.2');
    const before = h.calls.length;
    expect(await (await subscribeJson(h, { email: 'index@example.com', tag: 'store' }, '10.1.1.3')).json()).toEqual(CHECK);
    expect(await (await subscribeJson(h, { email: 'one@example.com', tag: 'product:ai-game-studio-setup' }, '10.1.1.4')).json()).toEqual(CHECK);
    expect(h.calls.length).toBe(before);
    // A different product is still a new scope.
    await subscribeJson(h, { email: 'one@example.com', tag: 'product:roblox-validation-system' }, '10.1.1.5');
    expect(h.calls.length).toBe(before + 1);
  });

  test('store and product broadcasts reach old and new subscribers once each', async () => {
    await activate('new-index@example.com', 'store', '10.1.2.1');
    await activate('old-index@example.com', 'kits', '10.1.2.2');
    await activate('new-one@example.com', 'product:ai-game-studio-setup', '10.1.2.3');
    await activate('old-one@example.com', 'kit:ai-game-studio-kit', '10.1.2.4');
    await activate('other@example.com', 'kit:roblox-drop-playbook', '10.1.2.5');
    await activate('news@example.com', 'newsletter', '10.1.2.6');
    h.db.run(`UPDATE subscribers SET tags_json = '["kits","store"]' WHERE email = 'old-index@example.com'`);

    const base = { subject: 'Live', text: 'It is here.', confirmSend: true };
    const preview = await admin(h, '/admin/broadcast/preview', { ...base, slug: 'store-note', tag: 'store' });
    expect(await preview.json()).toMatchObject({ audience: 'store', recipientCount: 2, remainingCount: 2 });
    let before = h.calls.length;
    const store = await admin(h, '/admin/broadcast/send', { ...base, slug: 'store-note', tag: 'store' });
    expect(await store.json()).toMatchObject({ ok: true, audience: 'store', sent: 2, status: 'sent' });
    expect(recipients(h.calls[before]!)).toEqual(['new-index@example.com', 'old-index@example.com']);

    before = h.calls.length;
    const product = await admin(h, '/admin/broadcast/send', { ...base, slug: 'setup-live', tag: 'product:ai-game-studio-setup' });
    expect(await product.json()).toMatchObject({ ok: true, sent: 2, status: 'sent' });
    expect(recipients(h.calls[before]!)).toEqual(['new-one@example.com', 'old-one@example.com']);

    const legacy = await admin(h, '/admin/broadcast/preview', { ...base, slug: 'legacy-name', tag: 'kit:ai-game-studio-kit' });
    expect(await legacy.json()).toMatchObject({ recipientCount: 2 });
  });

  test('stats merge legacy and current tags without double-counting subscribers', async () => {
    await activate('a@example.com', 'kits', '10.1.3.1');
    await activate('b@example.com', 'store', '10.1.3.2');
    await activate('c@example.com', 'kit:ai-game-studio-kit', '10.1.3.3');
    h.db.run(`UPDATE subscribers SET tags_json = '["kits","store"]' WHERE email = 'a@example.com'`);

    const res = await admin(h, '/admin/stats');
    const body = (await res.json()) as { byTag: Record<string, number> };
    expect(body.byTag).toEqual({
      store: 2,
      'product:ai-game-studio-setup': 1,
    });
  });

  test('part-sent broadcast started under a legacy tag resumes under the renamed store tag', async () => {
    await activate('a@example.com', 'kit:ai-game-studio-kit', '10.1.4.1');
    await activate('b@example.com', 'product:ai-game-studio-setup', '10.1.4.2');
    h.db.run(
      `INSERT INTO broadcasts (slug, subject, tag_filter, status, recipient_count, started_at)
       VALUES ('setup-launch', 'Setup live', 'kit:ai-game-studio-kit', 'sending', 1, '2026-12-23T00:00:00Z')`,
    );
    const subA = row(h, 'a@example.com')!;
    h.db.run(
      `INSERT INTO broadcast_deliveries (broadcast_slug, subscriber_id, status, updated_at)
       VALUES ('setup-launch', ?, 'sent', '2026-12-23T00:00:01Z')`,
      [subA.id],
    );

    const before = h.calls.length;
    const resumed = await admin(h, '/admin/broadcast/send', {
      slug: 'setup-launch',
      subject: 'Setup live',
      text: 'It is live.',
      tag: 'product:ai-game-studio-setup',
      confirmSend: true,
    });
    expect(resumed.status).toBe(200);
    expect(await resumed.json()).toMatchObject({ ok: true, sent: 1, remaining: 0, status: 'sent' });
    expect(recipients(h.calls[before]!)).toEqual(['b@example.com']);
  });
});

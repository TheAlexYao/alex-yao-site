// Email copy, Resend calls, and the small HTML pages the Worker serves.
// Copy rules: plain words, no em dashes, no hype.

import type { Env } from './types';
import { NEWSLETTER_TAG, PRODUCT_PREFIX, STORE_TAG, canonicalTag, escapeHtml } from './util';

const RESEND_API = 'https://api.resend.com';

export interface OutgoingEmail {
  from: string;
  to: string[];
  reply_to?: string;
  subject: string;
  text: string;
  html: string;
  headers?: Record<string, string>;
}

export interface ResendResult {
  ok: boolean;
  status: number;
  body: unknown;
}

async function resendPost(env: Env, path: string, payload: unknown, idempotencyKey?: string): Promise<ResendResult> {
  if (!env.RESEND_API_KEY) return { ok: false, status: 503, body: { error: 'RESEND_API_KEY is not set' } };
  const headers: Record<string, string> = {
    Authorization: `Bearer ${env.RESEND_API_KEY}`,
    'Content-Type': 'application/json',
  };
  if (idempotencyKey) headers['Idempotency-Key'] = idempotencyKey;
  try {
    const res = await fetch(`${RESEND_API}${path}`, { method: 'POST', headers, body: JSON.stringify(payload) });
    const body: unknown = await res.json().catch(() => null);
    return { ok: res.ok, status: res.status, body };
  } catch (error) {
    return { ok: false, status: 0, body: { error: String(error) } };
  }
}

export const sendEmail = (env: Env, email: OutgoingEmail, idempotencyKey?: string) =>
  resendPost(env, '/emails', email, idempotencyKey);

/** Up to 100 emails per call (Resend batch limit). */
export const sendBatch = (env: Env, emails: OutgoingEmail[], idempotencyKey?: string) =>
  resendPost(env, '/emails/batch', emails, idempotencyKey);

export const unsubscribeUrl = (env: Env, unsubToken: string) =>
  `${env.PUBLIC_BASE_URL}/unsubscribe?token=${encodeURIComponent(unsubToken)}`;

export function listHeaders(unsubUrl: string): Record<string, string> {
  return {
    'List-Unsubscribe': `<${unsubUrl}>`,
    'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click',
  };
}

// -------------------------------------------------------------- email HTML

const URL_RE = /(https?:\/\/[^\s<>"')]+)/g;

/** Turn plain text into simple, safe email HTML: paragraphs, line breaks, and links. */
export function textToHtml(text: string): string {
  return text
    .trim()
    .split(/\n{2,}/)
    .map((block) => {
      const inner = escapeHtml(block)
        .replace(URL_RE, (url) => `<a href="${url}" style="color:#0a3fd8;text-decoration:underline">${url}</a>`)
        .replace(/\n/g, '<br>');
      return `<p style="margin:0 0 16px">${inner}</p>`;
    })
    .join('\n');
}

function emailShell(bodyHtml: string, footerHtml = ''): string {
  return `<!doctype html>
<html lang="en">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="color-scheme" content="light"></head>
<body style="margin:0;padding:0;background:#faf7f0">
<div style="max-width:560px;margin:0 auto;padding:32px 24px;font:16px/1.6 -apple-system,BlinkMacSystemFont,'Segoe UI',Helvetica,Arial,sans-serif;color:#11162b">
${bodyHtml}
${footerHtml ? `<div style="margin-top:28px;padding-top:16px;border-top:1px solid #ddd5c7;font-size:13px;line-height:1.5;color:#5a647f">${footerHtml}</div>` : ''}
</div>
</body>
</html>`;
}

// ------------------------------------------------------------ confirm email

/** Plain words for what a scope signs someone up for. Legacy kits and kit:<slug> scopes read like their store names. */
export function scopeLabel(tag: string | null | undefined): string {
  if (!tag || tag === NEWSLETTER_TAG) return "Alex Yao's newsletter (new posts, benchmarks, and releases)";
  const scope = canonicalTag(tag);
  if (scope === STORE_TAG) return "one short note when a new release goes live in Alex Yao's store";
  if (scope.startsWith(PRODUCT_PREFIX)) {
    return `one note when the ${scope.slice(PRODUCT_PREFIX.length).replace(/[-_]+/g, ' ')} from Alex Yao goes live`;
  }
  return `Alex Yao's "${tag}" list`;
}

export function confirmEmail(env: Env, to: string, confirmUrl: string, tag?: string | null): OutgoingEmail {
  const asked = `Someone, hopefully you, asked to get ${scopeLabel(tag)} at this address.`;
  const text = [
    'Hi,',
    '',
    asked,
    '',
    'Confirm your email here:',
    confirmUrl,
    '',
    'The link works for 48 hours. If you did not ask for this, ignore this email and nothing happens.',
    '',
    'Alex',
    env.SITE_URL,
  ].join('\n');
  const button = `<p style="margin:8px 0 24px"><a href="${escapeHtml(confirmUrl)}" style="display:inline-block;padding:12px 20px;border-radius:8px;background:#0a3fd8;color:#faf7f0;font-weight:600;text-decoration:none">Confirm my email</a></p>`;
  const bodyHtml = [
    '<p style="margin:0 0 16px">Hi,</p>',
    `<p style="margin:0 0 16px">${escapeHtml(asked)}</p>`,
    button,
    `<p style="margin:0 0 16px;font-size:14px;color:#5a647f">Or paste this link into your browser:<br><a href="${escapeHtml(confirmUrl)}" style="color:#0a3fd8;word-break:break-all">${escapeHtml(confirmUrl)}</a></p>`,
    '<p style="margin:0 0 16px">The link works for 48 hours. If you did not ask for this, ignore this email and nothing happens.</p>',
    `<p style="margin:0">Alex<br><a href="${escapeHtml(env.SITE_URL)}" style="color:#0a3fd8">${escapeHtml(env.SITE_URL.replace(/^https?:\/\//, ''))}</a></p>`,
  ].join('\n');
  return {
    from: env.FROM_EMAIL,
    to: [to],
    reply_to: env.REPLY_TO,
    subject: 'Confirm your email for Alex Yao',
    text,
    html: emailShell(bodyHtml),
  };
}

// ------------------------------------------------------------ welcome email

export const WELCOME_ESSAYS = [
  { title: 'Games Are the Hardest Multimedia Benchmark in AI', path: '/posts/games-are-the-hardest-multimedia-benchmark-in-ai/' },
  { title: 'Autonomous Playtesting with Multi-Agent Loops', path: '/posts/autonomous-playtesting-with-multi-agent-loops/' },
  { title: 'Generate the Screen First, Then Break It Into Code', path: '/posts/generate-the-screen-first-then-break-it-into-code/' },
] as const;

export const WELCOME_GAMES = [
  { title: 'Ricochet Arena', where: 'Spawn', url: 'https://www.spawn.co/@ainekogames/ricochet-arena' },
  { title: 'Flood a School!', where: 'Roblox', url: 'https://www.roblox.com/games/138491724963236/Flood-a-School' },
] as const;

export function welcomeEmail(env: Env, to: string, unsubUrl: string): OutgoingEmail {
  const essays = WELCOME_ESSAYS.map((essay) => ({ ...essay, url: `${env.SITE_URL}${essay.path}` }));
  const text = [
    'Hi,',
    '',
    "You're on the list. I send a note when I publish a new post, a benchmark, or a new release. No weekly fluff.",
    '',
    'Three places to start:',
    '',
    ...essays.flatMap((essay, i) => [`${i + 1}. ${essay.title}`, essay.url, '']),
    'And two games built this way:',
    '',
    ...WELCOME_GAMES.map((game) => `- ${game.title} on ${game.where}: ${game.url}`),
    '',
    'Hit reply and tell me what you are building right now.',
    '',
    'Alex',
    '',
    `Unsubscribe anytime: ${unsubUrl}`,
  ].join('\n');

  const link = (href: string, label: string) =>
    `<a href="${escapeHtml(href)}" style="color:#0a3fd8;text-decoration:underline">${escapeHtml(label)}</a>`;
  const bodyHtml = [
    '<p style="margin:0 0 16px">Hi,</p>',
    "<p style=\"margin:0 0 16px\">You're on the list. I send a note when I publish a new post, a benchmark, or a new release. No weekly fluff.</p>",
    '<p style="margin:0 0 8px;font-weight:600">Three places to start:</p>',
    `<ol style="margin:0 0 20px;padding-left:22px">${essays.map((essay) => `<li style="margin:0 0 6px">${link(essay.url, essay.title)}</li>`).join('')}</ol>`,
    '<p style="margin:0 0 8px;font-weight:600">And two games built this way:</p>',
    `<ul style="margin:0 0 20px;padding-left:22px">${WELCOME_GAMES.map((game) => `<li style="margin:0 0 6px">${link(game.url, game.title)} on ${escapeHtml(game.where)}</li>`).join('')}</ul>`,
    '<p style="margin:0 0 16px">Hit reply and tell me what you are building right now.</p>',
    '<p style="margin:0">Alex</p>',
  ].join('\n');
  return {
    from: env.FROM_EMAIL,
    to: [to],
    reply_to: env.REPLY_TO,
    subject: "You're in. Here is where to start",
    text,
    html: emailShell(bodyHtml, `You get this because you confirmed your email at alexyao.me. ${link(unsubUrl, 'Unsubscribe')}`),
    headers: listHeaders(unsubUrl),
  };
}

// ---------------------------------------------------------- broadcast email

export interface BroadcastContent {
  subject: string;
  text: string;
  html?: string;
}

export function broadcastBodies(content: BroadcastContent, unsubUrl: string): { text: string; html: string } {
  const text = `${content.text.trim()}\n\n--\nYou get this because you joined Alex Yao's list at alexyao.me.\nUnsubscribe: ${unsubUrl}\n`;
  const footer = `You get this because you joined Alex Yao's list at alexyao.me. <a href="${escapeHtml(unsubUrl)}" style="color:#5a647f;text-decoration:underline">Unsubscribe</a>`;
  let html: string;
  if (content.html && content.html.trim()) {
    const block = `<div style="margin-top:28px;padding-top:16px;border-top:1px solid #ddd5c7;font-size:13px;line-height:1.5;color:#5a647f">${footer}</div>`;
    html = /<\/body>/i.test(content.html) ? content.html.replace(/<\/body>/i, `${block}</body>`) : `${content.html}\n${block}`;
  } else {
    html = emailShell(textToHtml(content.text), footer);
  }
  return { text, html };
}

export function broadcastEmail(env: Env, content: BroadcastContent, to: string, unsubUrl: string): OutgoingEmail {
  const bodies = broadcastBodies(content, unsubUrl);
  return {
    from: env.FROM_EMAIL,
    to: [to],
    reply_to: env.REPLY_TO,
    subject: content.subject,
    text: bodies.text,
    html: bodies.html,
    headers: listHeaders(unsubUrl),
  };
}

// --------------------------------------------------------------- web pages

export interface PageForm {
  action: string;
  fields: Record<string, string>;
  label: string;
}

/**
 * A small page in the site's cobalt-and-cream look (dark ink-blue when the reader prefers dark).
 * With `form`, the primary action is a POST button (so link scanners that only GET change nothing)
 * and the way back to the site becomes a quiet text link.
 */
export function page(env: Env, opts: { title: string; heading: string; body: string; button?: string; form?: PageForm }): string {
  const site = escapeHtml(env.SITE_URL);
  const actions = opts.form
    ? `<form method="post" action="${escapeHtml(opts.form.action)}">
${Object.entries(opts.form.fields)
  .map(([name, value]) => `<input type="hidden" name="${escapeHtml(name)}" value="${escapeHtml(value)}">`)
  .join('\n')}
<button class="button" type="submit">${escapeHtml(opts.form.label)}</button>
</form>
<p class="back"><a href="${site}/">${escapeHtml(opts.button ?? 'Back to alexyao.me')}</a></p>`
    : `<a class="button" href="${site}/">${escapeHtml(opts.button ?? 'Back to alexyao.me')}</a>`;
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex">
<title>${escapeHtml(opts.title)} · Alex Yao</title>
<style>
:root{--bg:#faf7f0;--surface:#f3eee3;--ink:#11162b;--muted:#5a647f;--line:#ddd5c7;--accent:#0a3fd8;--on-accent:#faf7f0;--mast:#0a3fd8;color-scheme:light dark}
@media (prefers-color-scheme:dark){:root{--bg:#050818;--surface:#0b1230;--ink:#f3ebd8;--muted:rgba(243,235,216,.72);--line:rgba(243,235,216,.14);--accent:#5b86ff;--on-accent:#050818;--mast:linear-gradient(118deg,#07164a 0%,#0a268a 100%)}}
*{box-sizing:border-box;margin:0;padding:0}
body{min-height:100vh;display:flex;flex-direction:column;background:var(--bg);color:var(--ink);font:400 16px/1.5 'Inter Tight',ui-sans-serif,system-ui,-apple-system,'Segoe UI',sans-serif;-webkit-font-smoothing:antialiased}
header{background:var(--mast);color:#f3ebd8}
.wrap{width:100%;max-width:608px;margin:0 auto;padding:0 24px}
.bar{display:flex;align-items:center;height:60px}
.brand{color:inherit;text-decoration:none;font-size:22px;font-weight:500;letter-spacing:-.045em}
main{flex:1;padding:56px 0 72px}
.card{padding:30px 28px;border:1px solid var(--line);border-radius:10px;background:var(--surface)}
.kicker{color:var(--muted);font:500 11px/1.4 'JetBrains Mono',ui-monospace,SFMono-Regular,Menlo,monospace;text-transform:uppercase;letter-spacing:.07em}
h1{margin:10px 0 10px;font-size:34px;font-weight:600;line-height:1.1;letter-spacing:-.035em}
p{color:var(--muted);font-size:17px;line-height:1.55}
p+p{margin-top:10px}
a{color:var(--accent)}
.button{display:inline-block;margin-top:22px;padding:12px 20px;border:0;border-radius:8px;background:var(--accent);color:var(--on-accent);font-family:inherit;font-size:16px;font-weight:600;line-height:1.5;text-decoration:none;cursor:pointer}
.button:focus-visible{outline:2px solid var(--accent);outline-offset:3px}
.back{margin-top:16px;font-size:15px}
</style>
</head>
<body>
<header><div class="wrap bar"><a class="brand" href="${site}/">alex yao</a></div></header>
<main><div class="wrap"><div class="card">
<p class="kicker">Email list</p>
<h1>${escapeHtml(opts.heading)}</h1>
${opts.body}
${actions}
</div></div></main>
</body>
</html>`;
}

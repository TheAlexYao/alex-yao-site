#!/usr/bin/env bun
// Local admin CLI for the alexyao.me email list (worker/).
//
//   bun run list:stats
//   bun run list:draft -- <slug> [--tag <tag> | --all]   write drafts/broadcasts/<slug>.json and preview it. Never sends.
//   bun run list:send  -- <slug> --confirm-send          send drafts/broadcasts/<slug>.json (resumes a part-sent one)
//
// Audience: newsletter subscribers by default. --tag store, --tag product:<slug>, or --all to change it.
//
// Env: LIST_API_URL (default https://list.ainekolabs.com), LIST_ADMIN_TOKEN (required for API calls).
// The token is read from the environment and never printed.

import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const SITE = 'https://www.alexyao.me';
const API = (process.env.LIST_API_URL || 'https://list.ainekolabs.com').replace(/\/+$/, '');
const SLUG_RE = /^[a-z0-9][a-z0-9-]{0,99}$/;
const TAG_RE = /^[a-z0-9:_-]{1,64}$/;

const USAGE = 'Usage: list-cli.mjs <stats | draft <slug> [--tag <tag> | --all] | send <slug> --confirm-send>';

function fail(message, code = 1) {
  console.error(`Error: ${message}`);
  process.exit(code);
}

const usage = (message) => fail(`${message}\n${USAGE}`, 2);

function token() {
  const value = process.env.LIST_ADMIN_TOKEN;
  if (!value) fail('LIST_ADMIN_TOKEN is not set. Export it in this shell first.');
  return value;
}

/** A short, single-line error string from the server, never a raw upstream body. */
function serverError(data) {
  const error = data && typeof data === 'object' ? data.error : undefined;
  return typeof error === 'string' ? error.replace(/[\r\n]+/g, ' ').slice(0, 300) : 'no error message';
}

async function api(path, body) {
  const res = await fetch(`${API}${path}`, {
    method: body === undefined ? 'GET' : 'POST',
    headers: {
      Authorization: `Bearer ${token()}`,
      ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  }).catch((error) => fail(`Could not reach ${API}: ${error?.message ?? 'network error'}`));
  let data;
  try {
    data = await res.json();
  } catch {
    fail(`${path} returned ${res.status} with a body that is not JSON. Check LIST_API_URL.`);
  }
  if (!data || typeof data !== 'object') fail(`${path} returned ${res.status} with an unexpected body.`);
  if (!res.ok) fail(`${path} returned ${res.status}: ${serverError(data)}`);
  return data;
}

/** The audience a draft or flag set means: { tag } or { all: true }. */
function audienceOf(spec) {
  return spec.all === true ? { all: true } : { tag: spec.tag || 'newsletter' };
}

const audienceText = (audience) =>
  audience.all ? 'all active subscribers (every scope)' : audience.tag === 'newsletter' ? 'newsletter (default)' : audience.tag;

function table(rows, headers) {
  const widths = headers.map((h, i) => Math.max(h.length, ...rows.map((r) => String(r[i]).length)));
  const line = (cells) => cells.map((c, i) => String(c).padEnd(widths[i])).join('  ');
  console.log(line(headers));
  console.log(widths.map((w) => '-'.repeat(w)).join('  '));
  for (const row of rows) console.log(line(row));
}

// ------------------------------------------------------------------ stats

async function stats() {
  const s = await api('/admin/stats');
  console.log(`List: ${API}\n`);
  table(
    [
      ['Active', s.active],
      ['Pending', s.pending],
      ['Unsubscribed', s.unsubscribed],
      ['Bounced', s.bounced ?? 0],
      ['Total', s.total],
    ],
    ['Status', 'Count'],
  );
  const tags = Object.entries(s.byTag ?? {});
  if (tags.length) {
    console.log('\nActive by tag');
    table(tags, ['Tag', 'Count']);
  }
  const sources = Object.entries(s.bySource ?? {});
  if (sources.length) {
    console.log('\nActive by source');
    table(sources, ['Source', 'Count']);
  }
  if (s.recentBroadcasts?.length) {
    console.log('\nRecent broadcasts');
    table(
      s.recentBroadcasts.map((b) => [
        String(b.sent_at ?? b.started_at ?? '').slice(0, 16).replace('T', ' '),
        b.slug,
        b.tag_filter ?? 'all',
        b.status ?? 'sent',
        b.recipient_count,
      ]),
      ['When (UTC)', 'Slug', 'Audience', 'Status', 'Recipients'],
    );
  }
}

// ------------------------------------------------------------------ draft

function parseFrontmatter(source) {
  const match = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?([\s\S]*)$/.exec(source);
  if (!match) return { data: {}, body: source };
  const data = {};
  for (const line of match[1].split(/\r?\n/)) {
    const kv = /^([A-Za-z][\w-]*):\s*(.*)$/.exec(line);
    if (!kv) continue;
    let value = kv[2].trim();
    if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
      value = value.slice(1, -1);
    }
    data[kv[1]] = value;
  }
  return { data, body: match[2] };
}

const plain = (markdown) =>
  markdown
    .replace(/!\[[^\]]*\]\([^)]*\)/g, '')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/[*_`~]+/g, '')
    .replace(/<[^>]+>/g, '')
    .replace(/\s+/g, ' ')
    .trim();

/** Up to three short highlights: section headings first, then opening sentences. */
function highlights(body) {
  const withoutCode = body.replace(/```[\s\S]*?```/g, '');
  const headings = [...withoutCode.matchAll(/^##\s+(.+)$/gm)].map((m) => plain(m[1])).filter(Boolean);
  const picks = headings.slice(0, 3);
  if (picks.length < 3) {
    const paragraphs = withoutCode
      .split(/\n{2,}/)
      .map((p) => p.trim())
      .filter((p) => p && !/^(#|>|-|\*|\d+\.|\||<)/.test(p))
      .map(plain);
    for (const paragraph of paragraphs) {
      if (picks.length >= 3) break;
      const sentence = (/^(.+?[.!?])(\s|$)/.exec(paragraph)?.[1] ?? paragraph).slice(0, 160);
      if (sentence && !picks.includes(sentence)) picks.push(sentence);
    }
  }
  return picks;
}

const escapeHtml = (s) =>
  String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');

function buildDraft(slug, audience) {
  const file = join(ROOT, 'src/content/writing', `${slug}.md`);
  if (!existsSync(file)) fail(`No post at ${relative(ROOT, file)}`);
  const { data, body } = parseFrontmatter(readFileSync(file, 'utf8'));
  if (!data.title) fail(`${relative(ROOT, file)} has no title`);
  const section = data.section === 'guides' ? 'guides' : 'posts';
  const url = data.externalUrl || `${SITE}/${section}/${slug}/`;
  const points = highlights(body);

  const text = [
    data.title,
    '',
    data.description ?? '',
    '',
    ...(points.length ? ['In this one:', ...points.map((p) => `- ${p}`), ''] : []),
    'Read it here:',
    url,
    '',
    'Alex',
  ].join('\n');

  const html = [
    `<h1 style="margin:0 0 12px;font-size:24px;line-height:1.25;color:#11162b">${escapeHtml(data.title)}</h1>`,
    data.description ? `<p style="margin:0 0 16px">${escapeHtml(data.description)}</p>` : '',
    points.length
      ? `<p style="margin:0 0 8px;font-weight:600">In this one:</p><ul style="margin:0 0 20px;padding-left:22px">${points
          .map((p) => `<li style="margin:0 0 6px">${escapeHtml(p)}</li>`)
          .join('')}</ul>`
      : '',
    `<p style="margin:0 0 24px"><a href="${escapeHtml(url)}" style="display:inline-block;padding:12px 20px;border-radius:8px;background:#0a3fd8;color:#faf7f0;font-weight:600;text-decoration:none">Read it</a></p>`,
    '<p style="margin:0">Alex</p>',
  ]
    .filter(Boolean)
    .join('\n');

  const wrapped = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"></head><body style="margin:0;padding:0;background:#faf7f0"><div style="max-width:560px;margin:0 auto;padding:32px 24px;font:16px/1.6 -apple-system,BlinkMacSystemFont,'Segoe UI',Helvetica,Arial,sans-serif;color:#11162b">\n${html}\n</div></body></html>`;

  return {
    slug,
    subject: data.title,
    text,
    html: wrapped,
    ...audience,
    url,
    createdAt: new Date().toISOString(),
  };
}

async function preview(content, audience) {
  return api('/admin/broadcast/preview', {
    slug: content.slug,
    subject: content.subject,
    text: content.text,
    html: content.html,
    ...audience,
  });
}

function printAudience(audience, p) {
  console.log(`Audience: ${audienceText(audience)}`);
  if (p) {
    console.log(`Recipients: ${p.recipientCount} active in this audience`);
    if (p.broadcastStatus === 'sending') console.log(`Part-sent: ${p.remainingCount} still to receive it. Sending resumes from there.`);
  }
}

async function draft(slug, audience) {
  if (!slug || !SLUG_RE.test(slug)) usage('draft needs a post slug.');
  if (audience.tag && !TAG_RE.test(audience.tag)) usage(`Tag "${audience.tag}" must match ${TAG_RE}`);
  const out = join(ROOT, 'drafts/broadcasts', `${slug}.json`);
  const content = buildDraft(slug, audience);
  mkdirSync(dirname(out), { recursive: true });
  writeFileSync(out, `${JSON.stringify(content, null, 2)}\n`);
  console.log(`Draft saved: ${relative(ROOT, out)}`);
  console.log('Edit the subject, text, and html there before sending.\n');

  if (!process.env.LIST_ADMIN_TOKEN) {
    printAudience(audience);
    console.log('Recipients: unknown (LIST_ADMIN_TOKEN is not set, so no server preview). Text version:\n');
    console.log(content.text);
    return;
  }
  const p = await preview(content, audience);
  printAudience(audience, p);
  if (p.alreadySent) console.log(`Warning: a broadcast with slug "${slug}" was already sent. Sending again will be refused.`);
  console.log(`Subject: ${p.subject}\n`);
  console.log(p.previewText);
  console.log('Nothing was sent.');
}

// ------------------------------------------------------------------- send

function readDraft(file) {
  let content;
  try {
    content = JSON.parse(readFileSync(file, 'utf8'));
  } catch (error) {
    fail(`${relative(ROOT, file)} is not valid JSON (${error instanceof SyntaxError ? error.message : 'unreadable'}). Fix it or run list:draft again.`);
  }
  if (!content || typeof content !== 'object' || Array.isArray(content)) fail(`${relative(ROOT, file)} must hold a JSON object.`);
  for (const key of ['slug', 'subject', 'text']) {
    if (typeof content[key] !== 'string' || !content[key].trim()) fail(`${relative(ROOT, file)} is missing "${key}".`);
  }
  if (content.tag !== undefined && (typeof content.tag !== 'string' || !TAG_RE.test(content.tag))) fail(`Draft tag must match ${TAG_RE}`);
  if (content.all !== undefined && typeof content.all !== 'boolean') fail('Draft "all" must be true or false.');
  if (content.all === true && content.tag) fail('Draft sets both "tag" and "all". Keep one.');
  return content;
}

// One server call sends up to 1,000 recipients; a bigger list resumes over several calls.
const MAX_SEND_CALLS = 50;

async function send(slug, confirmed) {
  if (!slug || !SLUG_RE.test(slug)) usage('send needs a draft slug.');
  const file = join(ROOT, 'drafts/broadcasts', `${slug}.json`);
  if (!existsSync(file)) fail(`No draft at ${relative(ROOT, file)}. Run list:draft first.`);
  const content = readDraft(file);
  const audience = audienceOf(content);

  if (!process.env.LIST_ADMIN_TOKEN && !confirmed) {
    printAudience(audience);
    console.log(`Not sending. Re-run with --confirm-send to send ${relative(ROOT, file)} for real.`);
    process.exit(2);
  }
  const p = await preview(content, audience);
  printAudience(audience, p);
  if (p.alreadySent) fail(`Broadcast "${content.slug}" was already sent.`);
  if (!confirmed) {
    console.log(`Not sending. Re-run with --confirm-send to send ${relative(ROOT, file)} for real.`);
    process.exit(2);
  }

  const payload = { confirmSend: true, slug: content.slug, subject: content.subject, text: content.text, html: content.html, ...audience };
  let sent = 0;
  let result;
  for (let call = 0; call < MAX_SEND_CALLS; call++) {
    result = await api('/admin/broadcast/send', payload);
    sent += Number(result.sent) || 0;
    console.log(`  sent ${result.sent}, failed ${result.failed}, still to send ${result.remaining}`);
    if (result.status === 'sent' || Number(result.failed) > 0 || !Number(result.sent)) break;
  }
  console.log(`Broadcast "${result.slug}" to ${result.audience}: ${sent} sent this run, ${result.delivered} delivered in total, ${result.remaining} left.`);
  if (result.status !== 'sent') {
    console.log('Not finished. Run the same send command again to resume; nobody who already got it is sent it twice.');
    process.exit(1);
  }
}

// ------------------------------------------------------------------- main

function parseArgs(argv) {
  const out = { positional: [], tag: undefined, all: false, confirmSend: false };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--') continue; // `bun run list:draft -- <slug>` may pass the separator through
    if (arg === '--tag') {
      const value = argv[i + 1];
      if (value === undefined || value.startsWith('-')) usage('--tag needs a value, for example --tag product:ai-game-studio-setup');
      if (out.tag !== undefined) usage('--tag given twice.');
      out.tag = value;
      i++;
    } else if (arg === '--all') out.all = true;
    else if (arg === '--confirm-send') out.confirmSend = true;
    else if (arg.startsWith('-')) usage(`Unknown option ${arg}`);
    else out.positional.push(arg);
  }
  if (out.tag !== undefined && out.all) usage('Use either --tag or --all, not both.');
  return out;
}

const [command, ...rest] = process.argv.slice(2);
const args = parseArgs(rest);

switch (command) {
  case 'stats':
    if (args.positional.length || args.tag !== undefined || args.all || args.confirmSend) usage('stats takes no arguments.');
    await stats();
    break;
  case 'draft':
    if (args.positional.length !== 1 || args.confirmSend) usage('draft takes one slug and never sends.');
    await draft(args.positional[0], args.all ? { all: true } : { tag: args.tag ?? 'newsletter' });
    break;
  case 'send':
    if (args.positional.length !== 1 || args.tag !== undefined || args.all) usage('send takes one slug; the audience comes from the draft file.');
    await send(args.positional[0], args.confirmSend);
    break;
  default:
    console.log(USAGE);
    process.exit(command ? 2 : 0);
}

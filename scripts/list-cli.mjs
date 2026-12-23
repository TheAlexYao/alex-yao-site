#!/usr/bin/env bun
// Local admin CLI for the alexyao.me email list (worker/).
//
//   bun run list:stats
//   bun run list:draft -- <slug> [--tag <tag>]    write drafts/broadcasts/<slug>.json and preview it. Never sends.
//   bun run list:send  -- <slug> --confirm-send   send drafts/broadcasts/<slug>.json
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

function fail(message) {
  console.error(`Error: ${message}`);
  process.exit(1);
}

function token() {
  const value = process.env.LIST_ADMIN_TOKEN;
  if (!value) fail('LIST_ADMIN_TOKEN is not set. Export it in this shell first.');
  return value;
}

async function api(path, body) {
  const res = await fetch(`${API}${path}`, {
    method: body === undefined ? 'GET' : 'POST',
    headers: {
      Authorization: `Bearer ${token()}`,
      ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  }).catch((error) => fail(`Could not reach ${API}: ${error.message}`));
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    fail(`${path} returned ${res.status}: ${data.error ?? JSON.stringify(data)}`);
  }
  return data;
}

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
      s.recentBroadcasts.map((b) => [b.sent_at.slice(0, 16).replace('T', ' '), b.slug, b.tag_filter ?? 'all', b.recipient_count]),
      ['Sent (UTC)', 'Slug', 'Tag', 'Recipients'],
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
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

function buildDraft(slug, tag) {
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
    `<p style="margin:0 0 24px"><a href="${url}" style="display:inline-block;padding:12px 20px;border-radius:8px;background:#0a3fd8;color:#faf7f0;font-weight:600;text-decoration:none">Read it</a></p>`,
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
    ...(tag ? { tag } : {}),
    url,
    createdAt: new Date().toISOString(),
  };
}

async function draft(slug, tag) {
  if (!slug || !SLUG_RE.test(slug)) fail('Usage: list:draft -- <slug> [--tag <tag>]');
  if (tag && !TAG_RE.test(tag)) fail(`Tag "${tag}" must match ${TAG_RE}`);
  const out = join(ROOT, 'drafts/broadcasts', `${slug}.json`);
  const content = buildDraft(slug, tag);
  mkdirSync(dirname(out), { recursive: true });
  writeFileSync(out, `${JSON.stringify(content, null, 2)}\n`);
  console.log(`Draft saved: ${relative(ROOT, out)}`);
  console.log('Edit the subject, text, and html there before sending.\n');

  if (!process.env.LIST_ADMIN_TOKEN) {
    console.log('LIST_ADMIN_TOKEN is not set, so no server preview. Text version:\n');
    console.log(content.text);
    return;
  }
  const preview = await api('/admin/broadcast/preview', {
    slug: content.slug,
    subject: content.subject,
    text: content.text,
    html: content.html,
    tag: content.tag,
  });
  console.log(`Recipients: ${preview.recipientCount}${content.tag ? ` (tag ${content.tag})` : ' (all active)'}`);
  if (preview.alreadySent) console.log(`Warning: a broadcast with slug "${slug}" was already sent. Sending again will be refused.`);
  console.log(`Subject: ${preview.subject}\n`);
  console.log(preview.previewText);
  console.log('Nothing was sent.');
}

// ------------------------------------------------------------------- send

async function send(slug, confirmed) {
  if (!slug || !SLUG_RE.test(slug)) fail('Usage: list:send -- <slug> --confirm-send');
  const file = join(ROOT, 'drafts/broadcasts', `${slug}.json`);
  if (!existsSync(file)) fail(`No draft at ${relative(ROOT, file)}. Run list:draft first.`);
  const content = JSON.parse(readFileSync(file, 'utf8'));
  if (!confirmed) {
    console.log(`Not sending. Re-run with --confirm-send to send ${relative(ROOT, file)} for real.`);
    process.exit(2);
  }
  const result = await api('/admin/broadcast/send', {
    confirmSend: true,
    slug: content.slug,
    subject: content.subject,
    text: content.text,
    html: content.html,
    tag: content.tag,
  });
  console.log(`Broadcast "${result.slug}": sent ${result.sent}, failed ${result.failed}.`);
  if (!result.ok) process.exit(1);
}

// ------------------------------------------------------------------- main

const [command, ...rest] = process.argv.slice(2);
const flag = (name) => rest.includes(name);
const option = (name) => {
  const i = rest.indexOf(name);
  return i >= 0 ? rest[i + 1] : undefined;
};
const positional = rest.filter((arg, i) => !arg.startsWith('--') && rest[i - 1] !== '--tag');

switch (command) {
  case 'stats':
    await stats();
    break;
  case 'draft':
    await draft(positional[0], option('--tag'));
    break;
  case 'send':
    await send(positional[0], flag('--confirm-send'));
    break;
  default:
    console.log('Usage: list-cli.mjs <stats | draft <slug> [--tag <tag>] | send <slug> --confirm-send>');
    process.exit(command ? 1 : 0);
}

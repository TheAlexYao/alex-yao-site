#!/usr/bin/env bun
// Anchor Scout: ranks saved vault sources that could anchor an alexyao.me essay.
// Read-only, except --write-queue. No network, no dependencies.
//
//   bun run scout -- --days 14 --limit 8
//   bun run scout -- --days 0 --topic games --json
//
// This repo is public. drafts/ANCHOR-QUEUE.md is gitignored and stays on this machine: never force-add it.
// In case it leaks anyway, it leaves out the private `why` notes and any project not marked streamSafe.
// The terminal and --json output show both.

import { existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { basename, dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const VAULT = join(homedir(), 'vault');
const CONCEPTS_DIR = join(VAULT, '60-sources/concepts');
const PROJECTS_DIR = join(VAULT, '20-projects');
const BOOKMARK_DIRS = [join(VAULT, '60-sources/bookmarks'), join(homedir(), 'brain/sources')];
const QUEUE_PATH = join(ROOT, 'drafts/ANCHOR-QUEUE.md');
const DAY_MS = 86_400_000;
const MIN_PROSE_WORDS = 350;

const USAGE = `Usage: bun run scout -- [options]
  --days <N>              Captured in the last N days (default 30, 0 = all time)
  --topic <query>         Filter on title, tags, serves, why and body
  --limit <N>             Number of candidates to show (default 8)
  --include-concepts      Also scan vault concept notes
  --include-covered       Keep sources already cited in published pieces or drafts
  --all-types             Keep thin notes, and do not down-rank showcases or code dumps
  --json                  Print JSON only
  --write-queue           Write drafts/ANCHOR-QUEUE.md (local, gitignored)
  --bookmarks-dir <path>  Default ~/vault/60-sources/bookmarks, then ~/brain/sources`;

// ---------- Editorial rules ----------

const CONFIDENTIAL = /beat[\s_-]?library|bowie/i;

const PARKED = [
  'catchfrase', 'comic-arena', 'aineko-arcade', 'nocturne', 'ainekocos', 'ai-sdr', 'zevari',
  'equipmentfx', 'desktop-pets', 'parley', 'flaura',
];
const PARKED_RE = new RegExp(`\\b(${PARKED.map((p) => p.replaceAll('-', '[\\s_-]?')).join('|')})\\b`, 'i');
const isParkedServe = (s) => PARKED.some((p) => s === p || s.startsWith(`${p}-`));

const SERVES_FIT = {
  'alexyao-me': 15, 'ai-systems': 11, 'aineko-labs': 10, 'aineko-games': 9, 'personal-brand': 8, 'streaming-ai': 7,
};

const PILLARS = {
  'Agents and harnesses': /\bagents?\b|\bsub ?agents?\b|\bharness(es)?\b|\borchestrat|\bloop engineering\b/,
  'Hyperfirms': /\bhyperfirms?\b|\bone person (company|studio|business)\b|\bautonomous (company|firm|operations)\b/,
  'AI and games': /\bgames?\b|\bgame ?dev\b|\bplaytest/,
  'Roblox engineering': /\broblox\b|\bluau\b/,
  'Benchmarks and evals': /\bbenchmarks?\b|\bevals?\b|\bleaderboard\b/,
  'Writing and anti-slop': /\bslop\b|\bwriting\b|\bessays?\b|\bai readable\b/,
  'Local-first macOS': /\blocal first\b|\bmacos\b|\bapple silicon\b|\bmlx\b|\bon device\b/,
};

const FORMAT_MARKERS = /\b(monograph|essay|manifesto|benchmark|thesis|post-?mortem|teardown|playbook|case study|lessons)\b/i;
const STUDY_MARKERS = /\b(benchmarks?|evals?|study|leaderboard|experiment)\b/i;
const TOOL_MARKERS = /\b(github|repos?|open[- ]source|cli|sdk|mcp|extension|plugin|skills?|architecture|harness|tool(s|kit)?|font|engine)\b/i;
const SHOWCASE = /\b(hud|ui) (showcase|kit|reference|redesign)\b|\bscreen space\b|\bthumbnail formats?\b|\bswipe files?\b|\bprompt packs?\b|\bvisual reference\b|\bhuds?\b|\b\d+ (\w+ ){0,2}(prompts|github (repos|projects))\b/i;
const SHOWCASE_TOPIC = /\b(huds?|ui|screen[- ]space|thumbnails?|swipe|prompts?|skills?|repos?|showcase)\b/i;

// What each project has real proof in. Keywords from its overview and status are added on top.
const PROJECT_HINTS = {
  'aineko-games': ['game-dev', 'gamedev', 'ai-games', 'game-design', 'playtesting', 'vibe-coding', 'threejs', 'spawn', 'roguelike'],
  'aineko-labs': ['hyperfirm', 'autonomous-operations', 'ai-studio', 'one-person-company'],
  'aineko-t3-frontend': ['t3-code', 'orchestrator', 'multi-agent', 'agent-fleet'],
  'alexyao-me': ['writing', 'blog', 'essay', 'anti-slop', 'ai-slop', 'slop', 'newsletter', 'ai-readable-publishing', 'personal-website'],
  'conservation-roguelite': ['conservation', 'wildlife'],
  'cozyclay-workflows': ['cozyclay', 'ugc', 'ai-ugc', 'animation', 'anime'],
  'glass-rocket': ['roblox', 'luau', 'roblox-dev', 'simulator'],
  'pico-space-program': ['pico', 'augmented-reality', 'ar', 'vr', 'headset'],
  'seo-operator': ['seo', 'geo', 'aeo', 'ai-seo', 'ai-search', 'search-console'],
  'speed-to-lead': ['voice-agent', 'voice-agents', 'voice-ai', 'speed-to-lead'],
  'steady-oled': ['oled', 'macos', 'menu-bar', 'swift', 'apple-silicon'],
  'streaming-ai': ['streaming', 'livestream', 'twitch', 'obs', 'youtube', 'clips'],
  'tripothon-2027': ['tripo', 'tripo3d', 'image-to-3d'],
  'vocab-reels': ['vocabulary', 'motion-graphics', 'pwa', 'spaced-repetition'],
  'xbox-dictate': ['dictation', 'controller', 'computer-use', 'macos', 'voice-input'],
};

const words = (s) => new Set(s.split(/\s+/).filter(Boolean));
const STOP = words(`a about after all alone also an and any are as at be been best but by can do does every for from full get
  got had has have how i if in into is it its just like make makes making more most my new no not of on one or our out over
  part post posts pro real source sources so than that the their them then these they this to too up us use used using via was
  way we what when where which who why will with without you your ai claude gpt chatgpt gemini opus astra fable grok codex
  free guide course thread article tweet things should know ever going now live`);
// Too common to prove that two authors are writing about the same thing.
const GENERIC = words(`agent agents game games roblox github repo repos video videos skill skills prompt prompts tool tools
  hud ui code coding build building app apps design image images nano banana character animation workflow workflows style
  studio open web dev system systems model models data content creator creators growth marketing business viral vibe coded
  month week day year million first thumbnail thumbnails youtube title titles
  reading list bot ad ads paid meta playbook screen recording personal brand search usage financial freedom plugin
  setup pixel art`);

// ---------- Small helpers ----------

function fail(message, code = 1) {
  console.error(`Error: ${message}`);
  process.exit(code);
}

const clamp = (n, lo, hi) => Math.min(hi, Math.max(lo, n));
const isMarkdown = (name) => name.endsWith('.md') && !/^(readme|index)\.md$/i.test(name);
const expandHome = (p) => resolve(p.replace(/^~(?=$|\/)/, homedir()));
const tildePath = (p) => (p.startsWith(`${homedir()}/`) ? `~${p.slice(homedir().length)}` : p);
const spaced = (s) => s.toLowerCase().replace(/[-_]+/g, ' ');
const tokenize = (s) => s.toLowerCase().replace(/['’]/g, '').split(/[^\p{L}\p{N}]+/u).filter((t) => t.length > 1);

/** One printable line: no control characters, no em dashes. */
function clean(value) {
  return String(value ?? '')
    .replace(/[\p{Cc}\p{Cf}]+/gu, ' ')
    .replace(/(\d)\s*[\u2014\u2015]\s*(?=\d)/g, '$1-')
    .replace(/\s*[\u2014\u2015]+\s*/g, ' - ')
    .replace(/\s+/g, ' ')
    .trim();
}

function readDir(dir) {
  return existsSync(dir) ? readdirSync(dir, { withFileTypes: true }) : [];
}

// ---------- CLI ----------

function parseArgs(argv) {
  const opts = {
    days: 30, limit: 8, topic: '', includeConcepts: false, includeCovered: false,
    allTypes: false, json: false, writeQueue: false, bookmarksDir: '',
  };
  const key = (flag) => flag.slice(2).replace(/-(\w)/g, (_, c) => c.toUpperCase());
  for (let i = 0; i < argv.length; i++) {
    const [flag, ...rest] = argv[i].split('=');
    if (flag === '--') continue;
    if (flag === '--help' || flag === '-h') {
      console.log(USAGE);
      process.exit(0);
    }
    const name = flag.startsWith('--') ? key(flag) : '';
    if (!Object.hasOwn(opts, name)) fail(`Unknown option ${argv[i]}\n${USAGE}`, 2);
    if (typeof opts[name] === 'boolean') {
      if (rest.length) fail(`${flag} takes no value`, 2);
      opts[name] = true;
      continue;
    }
    const value = rest.length ? rest.join('=') : argv[++i];
    if (!value?.trim() || (!rest.length && value.startsWith('--'))) fail(`${flag} needs a value`, 2);
    if (typeof opts[name] === 'number') {
      if (!/^\d+$/.test(value) || (name === 'limit' && Number(value) === 0)) {
        fail(`${flag} needs a ${name === 'limit' ? 'positive' : 'non-negative'} whole number`, 2);
      }
      opts[name] = Number(value);
    } else {
      opts[name] = value.trim();
    }
  }
  return opts;
}

// ---------- Parsing ----------

function parseScalar(raw) {
  const s = raw.trim();
  const quoted = s.match(/^"((?:\\.|[^"\\])*)"|^'((?:''|[^'])*)'/);
  if (quoted?.[1] !== undefined) return quoted[1].replace(/\\(["\\/])/g, '$1').replace(/\\[nt]/g, ' ');
  if (quoted) return quoted[2].replaceAll("''", "'");
  return s.replace(/(^|\s)#.*$/, '').trim();
}

function parseInlineList(raw) {
  const inner = raw.trim().replace(/^\[/, '').replace(/\][^\]]*$/, '');
  return (inner.match(/"(?:\\.|[^"\\])*"|'(?:''|[^'])*'|[^,]+/g) || []).map(parseScalar).filter(Boolean);
}

/** The YAML subset the vault uses: scalars, block scalars, inline lists and dash lists. Null when there is no block. */
function parseFrontmatter(text) {
  const match = text.match(/^\uFEFF?---[ \t]*\r?\n([\s\S]*?)\r?\n---[ \t]*(?:\r?\n|$)/);
  if (!match) return null;
  const data = {};
  const lines = match[1].split(/\r?\n/);
  for (let i = 0; i < lines.length; i++) {
    const pair = lines[i].match(/^([\w-]+):(?:\s+(.*)|\s*)$/);
    if (!pair) continue;
    let value = (pair[2] || '').trim();
    const nested = [];
    const isNested = (line) => /^\s+\S/.test(line) || /^-\s/.test(line) || !line.trim();
    if (value.startsWith('[')) {
      while (!/\]\s*(#.*)?$/.test(value) && i + 1 < lines.length) value += ` ${lines[++i].trim()}`;
      data[pair[1]] = parseInlineList(value);
      continue;
    }
    while (i + 1 < lines.length && isNested(lines[i + 1])) nested.push(lines[++i].trim());
    const filled = nested.filter(Boolean);
    if (/^[|>][+-]?$/.test(value)) data[pair[1]] = filled.join(' ');
    else if (!value && filled.length && filled.every((l) => l.startsWith('-'))) {
      data[pair[1]] = filled.map((l) => parseScalar(l.slice(1))).filter(Boolean);
    } else data[pair[1]] = parseScalar([value, ...filled].join(' '));
  }
  return { data, body: text.slice(match[0].length) };
}

const asList = (v) => (Array.isArray(v) ? v : v ? String(v).split(',') : []).map((s) => s.trim().toLowerCase()).filter(Boolean);
const asText = (v) => (Array.isArray(v) ? v.join(', ') : String(v ?? ''));

function splitCode(body) {
  const prose = [];
  let fence = '';
  let code = 0;
  const lines = body.split(/\r?\n/);
  for (const line of lines) {
    const mark = line.match(/^\s*(?:>\s*)*(`{3,}|~{3,})(.*)$/);
    if (fence) {
      code++;
      if (mark && mark[1][0] === fence[0] && mark[1].length >= fence.length && !mark[2].trim()) fence = '';
    } else if (mark) {
      code++;
      fence = mark[1];
    } else prose.push(line);
  }
  return { prose, codeRatio: lines.length ? code / lines.length : 0 };
}

function countWords(proseLines) {
  const text = proseLines
    .filter((l) => !/^\s*(?:>\s*)*!\[/.test(l))
    .join('\n')
    .replace(/https?:\/\/[^\s)>\]]+/g, ' ');
  const cjk = (text.match(/[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]/gu) || []).length;
  const latin = (text.match(/[\p{Script=Latin}\p{Script=Cyrillic}\p{Script=Hangul}\p{N}][\p{L}\p{N}'’.-]*/gu) || []).length;
  return latin + Math.round(cjk / 2);
}

const URL_RE = /https?:\/\/[^\s<>"'`)\]}|\\]+/g;
const findUrls = (text) => (text.match(URL_RE) || []).map((u) => u.replace(/[.,;:!?*_…]+$/, ''));
const hostOf = (url) => (url.match(/^https?:\/\/([^/?#:]+)/i)?.[1] || '').toLowerCase().replace(/^www\./, '');
const X_HOST = /(^|\.)(x\.com|twitter\.com|twimg\.com|t\.co)$/;
const NOT_ARTICLE_HOST = /(^|\.)(github\.com|githubusercontent\.com|youtube\.com|youtu\.be|tiktok\.com|instagram\.com|linkedin\.com|reddit\.com|discord\.(gg|com)|apple\.com|npmjs\.com|roblox\.com|google\.com|vimeo\.com)$/;
const MEDIA_FILE = /\.(png|jpe?g|gif|webp|svg|mp4|mov|mp3|wav|zip)$/i;
const ARTICLE_PATH = /\/(blog|essays?|articles?|posts?|p|research|papers?|abs|writing|notes|news)\/[^/?#]{4,}|\/essay\b/i;
const ARTICLE_HOST = /(^|\.)(substack\.com|medium\.com|arxiv\.org|mirror\.xyz)$/;

const BARE_ROOT = /^https?:\/\/[^/?#]+\/?(?:[?#].*)?$/i;
const ESSAY_LABEL = /\b(monograph|essay|article|blog post)\b/i;
const MIN_HOMEPAGE_WORDS = 120;

/**
 * Long-form pieces outside X. `canonical` is the piece itself: the note's own URL or a link labelled as the article.
 * `linked` also accepts any article-shaped link, which is enough to keep a thin note but earns no depth points.
 * A bare homepage counts only when a line calls it an essay or article, or the note captured real text from it.
 */
function findLongForm(ownUrls, body, externalUrls, proseWords) {
  const labelled = new Set(body.split('\n').filter((l) => ESSAY_LABEL.test(l.replace(URL_RE, ' '))).flatMap(findUrls).map(normalizeUrl));
  const usable = (u) => {
    const host = hostOf(u);
    return host && !X_HOST.test(host) && !NOT_ARTICLE_HOST.test(host) && !MEDIA_FILE.test(u)
      && (!BARE_ROOT.test(u) || proseWords >= MIN_HOMEPAGE_WORDS || labelled.has(normalizeUrl(u)));
  };
  let canonical = ownUrls.find(usable) || '';
  for (const line of canonical ? [] : body.split('\n')) {
    const label = line.match(/\b(canonical|monograph|full (essay|article|text)|blog post|original (essay|article))\b/i);
    const url = label && findUrls(line).find(usable);
    if (url) {
      canonical = url;
      break;
    }
  }
  const linked = Boolean(canonical) || externalUrls.some((u) => usable(u) && (ARTICLE_PATH.test(u) || ARTICLE_HOST.test(hostOf(u))));
  return { canonical, linked };
}

const validDate = (v) => {
  const day = asText(v).match(/^\d{4}-\d{2}-\d{2}/)?.[0];
  return day && !Number.isNaN(Date.parse(day)) ? day : '';
};

function loadDoc(path, kind) {
  const text = readFileSync(path, 'utf8');
  const parsed = parseFrontmatter(text);
  const file = basename(path);
  const stem = file.replace(/\.md$/, '');
  if (!parsed) return { path, file, stem, kind, unreadable: true };
  const { data: fm, body } = parsed;
  const tags = asList(fm.tags);
  const serves = asList(fm.serves);
  const title = clean(asText(fm.title) || body.match(/^#\s+(.+)$/m)?.[1] || spaced(stem));
  const why = clean(asText(fm.why));
  const author = clean(asText(fm.author));
  const url = asText(fm.url);
  const { prose, codeRatio } = splitCode(body);
  const ownUrls = [url, asText(fm.article_url), asText(fm.url_secondary)].filter(Boolean);
  const externalUrls = [...new Set([...ownUrls.flatMap(findUrls), ...findUrls(body)])].filter((u) => !X_HOST.test(hostOf(u)));
  const proseWords = countWords(prose);
  const longForm = findLongForm(ownUrls, body, externalUrls, proseWords);
  const isConcept = kind === 'concept';
  const slug = stem.replace(/^\d{4}-\d{2}-\d{2}-/, '');
  const handle = (author.match(/@(\w+)/)?.[1] || url.match(/(?:x|twitter)\.com\/(\w+)\/(?:status|article)/)?.[1] || '').toLowerCase();
  const authorTokens = new Set([...tokenize(author), ...tokenize(handle)]);
  return {
    path, file, stem, slug, kind, title, author, url, ownUrls, tags, serves, why, body, rawText: text,
    type: asText(fm.type),
    streamSafe: fm.streamSafe === undefined ? null : asText(fm.streamSafe) === 'true',
    captured: validDate(fm.captured) || validDate(stem)
      || (isConcept ? validDate(fm.updated) || validDate(fm.date) || validDate(fm.created) : ''),
    updated: validDate(fm.updated),
    rawBytes: Buffer.byteLength(text),
    proseWords,
    codeRatio: Number(codeRatio.toFixed(3)),
    headingCount: prose.filter((l) => /^#{2,3}\s/.test(l)).length,
    externalUrls,
    longFormUrl: longForm.canonical,
    linksLongForm: longForm.linked,
    isXArticle: /x\.com\/(i|\w+)\/article\b|\bX Article\b/i.test(`${url}\n${body}`),
    authorKey: handle || (/^(unknown|n\/a)?$/i.test(author) ? '' : author.toLowerCase()),
    authorTokens,
    meta: spaced(`${title} ${tags.join(' ')} ${why}`),
    headline: spaced(`${title} ${tags.join(' ')} ${slug}`),
  };
}

function loadDocs(dir, kind) {
  return readDir(dir)
    .filter((e) => e.isFile() && isMarkdown(e.name))
    .map((e) => loadDoc(join(dir, e.name), kind));
}

// ---------- Exclusion gates ----------

const YOUTUBE_ID = /^https?:\/\/(?:[\w-]+\.)?(?:youtu\.be\/|youtube\.com\/(?:(?:shorts|live|embed)\/|watch\/?\?(?:[^#]*[&;])?v=))([\w-]+)/i;
/** Drops query strings, except the YouTube video ID, which is case-sensitive and is the only thing naming the video. */
function normalizeUrl(u) {
  const video = u.match(YOUTUBE_ID)?.[1];
  return video ? `youtube.com/watch?v=${video}` : stripUrl(u);
}
const stripUrl = (u) => u.toLowerCase().replace(/^https?:\/\/(www\.)?/, '').replace(/[?#].*$/, '').replace(/\/+$/, '');
const statusIds = (text) => [...text.matchAll(/\/status\/(\d+)/g)].map((m) => m[1]);

function loadCovered() {
  const files = readDir(join(ROOT, 'src/content/writing')).filter((e) => isMarkdown(e.name)).map((e) => join(ROOT, 'src/content/writing', e.name));
  for (const dir of readDir(join(ROOT, 'drafts')).filter((e) => e.isDirectory())) {
    for (const name of ['brief.md', 'draft.md', 'outline.md']) files.push(join(ROOT, 'drafts', dir.name, name));
  }
  const text = files.filter((f) => existsSync(f)).map((f) => readFileSync(f, 'utf8')).join('\n');
  return {
    urls: new Set(findUrls(text).map(normalizeUrl)),
    ids: new Set(statusIds(text)),
    stems: new Set((text.match(/\d{4}-\d{2}-\d{2}-[a-z0-9-]+/gi) || []).map((s) => s.toLowerCase())),
  };
}

const isCovered = (doc, covered) =>
  covered.stems.has(doc.stem.toLowerCase())
  || [...doc.ownUrls, doc.longFormUrl].filter(Boolean).some((u) => covered.urls.has(normalizeUrl(u)) || statusIds(u).some((id) => covered.ids.has(id)));

/** Tests the whole raw file, so nothing the parser skips can hide a name. Parsed fields catch values folded over lines. */
const isConfidential = (doc) =>
  CONFIDENTIAL.test(doc.rawText)
  || CONFIDENTIAL.test([doc.file, doc.title, doc.why, doc.author, ...doc.ownUrls, ...doc.serves, ...doc.tags].join('\n'));

const isParked = (doc) =>
  (doc.serves.length > 0 && doc.serves.every(isParkedServe)) || PARKED_RE.test(doc.title) || PARKED_RE.test(spaced(doc.slug));

function matchTopic(doc, topic) {
  if (!topic) return '';
  const terms = topic.toLowerCase().split(/\s+/);
  const hits = (text) => terms.every((t) => text.includes(t));
  if (hits(`${doc.title} ${doc.tags.join(' ')} ${doc.serves.join(' ')} ${doc.why}`.toLowerCase())) return 'metadata';
  return hits(`${doc.title} ${doc.body}`.toLowerCase()) ? 'body' : '';
}

// ---------- Proof: active projects ----------

function loadProjects() {
  const projects = [];
  for (const dir of readDir(PROJECTS_DIR)) {
    if (!dir.isDirectory() || dir.name.startsWith('_') || isParkedServe(dir.name) || CONFIDENTIAL.test(dir.name)) continue;
    const texts = ['overview.md', 'status.md'].map((f) => join(PROJECTS_DIR, dir.name, f)).filter((f) => existsSync(f)).map((f) => readFileSync(f, 'utf8'));
    if (!texts.length) continue;
    const fm = parseFrontmatter(texts[0])?.data || {};
    const name = asText(fm.name) || dir.name;
    if (CONFIDENTIAL.test(name) || PARKED_RE.test(name)) continue;
    if (fm.status && !/^(active|live|shipped)/i.test(asText(fm.status))) continue;
    // Most overviews name Beatlibrary only to say it is out of bounds, so drop those lines, not the project.
    const text = texts.join('\n').split('\n').filter((l) => !CONFIDENTIAL.test(l)).join('\n').replace(URL_RE, ' ').replace(/`[^`]*`/g, ' ');
    const counts = new Map();
    for (const t of tokenize(text)) if (t.length > 3 && !/\d/.test(t) && !STOP.has(t)) counts.set(t, (counts.get(t) || 0) + 1);
    projects.push({ slug: dir.name, streamSafe: asText(fm.streamSafe) === 'true', counts, hints: new Set(PROJECT_HINTS[dir.name] || []) });
  }
  // Keep a project's own vocabulary only: said at least 3 times there, and rare in the other projects.
  const spread = new Map();
  for (const p of projects) for (const t of p.counts.keys()) spread.set(t, (spread.get(t) || 0) + 1);
  for (const p of projects) {
    p.keywords = new Set([...p.counts].filter(([t, n]) => n >= 3 && spread.get(t) <= 2).sort((a, b) => b[1] - a[1]).slice(0, 25).map(([t]) => t));
  }
  return projects;
}

function matchProjects(doc, projects) {
  const prose = ` ${spaced(`${doc.title} ${doc.why}`).replace(/[^\p{L}\p{N}]+/gu, ' ')} `;
  const tagSet = new Set(doc.tags);
  const proseTokens = new Set(tokenize(prose));
  return projects
    .map((p) => {
      const direct = doc.serves.includes(p.slug);
      let strength = direct ? 6 : 0;
      for (const hint of [p.slug, ...p.hints]) {
        if (tagSet.has(hint)) strength += 3;
        else if (prose.includes(` ${spaced(hint)} `)) strength += 2;
      }
      // Overview vocabulary supports a match but cannot make one alone, because words like "platform" slip in.
      strength += Math.min(2, [...p.keywords].filter((k) => tagSet.has(k) || proseTokens.has(k)).length);
      return { slug: p.slug, streamSafe: p.streamSafe, direct, strength };
    })
    .filter((m) => m.strength >= 3)
    .sort((a, b) => b.strength - a.strength || a.slug.localeCompare(b.slug))
    .slice(0, 3);
}

// ---------- Scoring ----------

const isShowcase = (doc) => SHOWCASE.test(doc.headline);
const isCodeDump = (doc) => doc.codeRatio > 0.45 || (doc.rawBytes > 25_000 && (doc.codeRatio > 0.35 || (doc.proseWords * 6) / doc.rawBytes < 0.4));

/** Linear steps between [words, points] stops. */
function lengthPoints(n) {
  const stops = [[0, 0], [150, 1], [350, 5], [700, 12], [1500, 16], [3000, 19], [Infinity, 19]];
  const i = stops.findIndex(([w]) => n < w);
  const [w0, p0] = stops[i - 1];
  const [w1, p1] = stops[i];
  return w1 === Infinity ? p1 : p0 + ((n - w0) / (w1 - w0)) * (p1 - p0);
}

function scoreDoc(doc, { projects, days, now, neutralTypes }) {
  const flags = [];
  let depth = lengthPoints(doc.proseWords) + Math.min(5, doc.headingCount * 0.7);
  if (FORMAT_MARKERS.test(doc.headline)) depth += 5;
  else if (FORMAT_MARKERS.test(doc.why)) depth += 3;
  if (doc.isXArticle) depth += 3;
  if (doc.longFormUrl) depth += 3;

  const serveFits = doc.serves.map((s) => SERVES_FIT[s] || 0).filter(Boolean).sort((a, b) => b - a);
  const pillars = Object.keys(PILLARS).filter((name) => PILLARS[name].test(doc.meta));
  // Notes saved before November have no `serves`, so their pillar match carries more of the score.
  const pillarPoints = doc.serves.length ? Math.min(12, pillars.length * 5) : Math.min(20, pillars.length * 8);
  let fit = (serveFits[0] || 0) + Math.min(3, Math.max(0, serveFits.length - 1) * 1.5) + pillarPoints;

  const matches = matchProjects(doc, projects);
  const direct = matches.filter((m) => m.direct).length;
  let proof = matches.length * 4 + (direct ? 5 : 0) + Math.max(0, direct - 1) * 2;

  if (!neutralTypes) {
    if (isShowcase(doc)) flags.push('showcase');
    if (isCodeDump(doc)) flags.push('code-heavy');
    if (flags.length) {
      depth -= 14 * flags.length;
      fit *= 0.6;
      proof *= 0.6;
    }
  }

  const age = doc.captured ? Math.max(0, (now - Date.parse(doc.captured)) / DAY_MS) : Infinity;
  const signal = 8 * clamp(1 - age / ((days || 365) + 1), 0, 1);
  return {
    breakdown: {
      depth: Math.round(clamp(depth, 0, 35)), fit: Math.round(clamp(fit, 0, 30)),
      proof: Math.round(clamp(proof, 0, 20)), signal: Math.round(signal),
    },
    matches, pillars, flags,
  };
}

const total = (b) => b.depth + b.fit + b.proof + b.signal;

function categorize(doc, clusterCount) {
  if (clusterCount > 1) return `Cluster (${clusterCount})`;
  if (STUDY_MARKERS.test(doc.headline)) return 'Benchmark / Study';
  if (/\b(monograph|essay|manifesto|thesis)\b/i.test(`${doc.headline} ${doc.why}`)) return 'Monograph / Essay';
  if (hostOf(doc.url) === 'github.com' || TOOL_MARKERS.test(doc.headline)) return 'Architecture / Tool';
  return doc.proseWords >= 700 || doc.isXArticle || doc.longFormUrl ? 'Monograph / Essay' : 'Architecture / Tool';
}

// ---------- Clustering ----------

/** Two-word slug phrases that show up in only a few notes, such as slop-sans. */
function addClusterKeys(docs) {
  const spread = new Map();
  for (const doc of docs) {
    const parts = doc.slug.toLowerCase().split('-');
    doc.stems = new Set();
    doc.sourceKeys = new Set(doc.ownUrls.flatMap(findUrls).flatMap((u) => (statusIds(u).length ? statusIds(u) : [normalizeUrl(u)])));
    for (let i = 0; i + 1 < parts.length; i++) {
      const pair = [parts[i], parts[i + 1]];
      if (pair.every((t) => t.length > 2 && !/\d/.test(t) && !STOP.has(t) && !GENERIC.has(t) && !doc.authorTokens.has(t))) doc.stems.add(pair.join('-'));
    }
    for (const s of doc.stems) spread.set(s, (spread.get(s) || 0) + 1);
    doc.topicTokens = new Set([...tokenize(doc.title), ...doc.tags.flatMap(tokenize)]
      .filter((t) => t.length > 2 && !/^\d+$/.test(t) && !STOP.has(t) && !doc.authorTokens.has(t)));
  }
  for (const doc of docs) doc.stems = new Set([...doc.stems].filter((s) => spread.get(s) <= 5));
}

const overlaps = (a, b) => [...a].some((x) => b.has(x));
const isRelated = (a, b) => overlaps(a.sourceKeys, b.sourceKeys) || (a.authorKey && a.authorKey === b.authorKey && overlaps(a.topicTokens, b.topicTokens)) || overlaps(a.stems, b.stems);

/** Splits members into new sources and repeat captures of a tweet or article already in the cluster. */
function splitRepeats({ primary, members }) {
  const seen = new Set(primary.doc.sourceKeys);
  const distinct = [];
  const repeats = [];
  for (const m of members) {
    (overlaps(m.doc.sourceKeys, seen) ? repeats : distinct).push(m);
    for (const key of m.doc.sourceKeys) seen.add(key);
  }
  return { distinct, repeats };
}

/** First doc wins, and every member must relate to it directly, so clusters cannot chain into unrelated topics. */
function cluster(scored) {
  const open = [...scored];
  const clusters = [];
  while (open.length) {
    const primary = open.shift();
    const members = [];
    for (let i = open.length - 1; i >= 0; i--) if (isRelated(primary.doc, open[i].doc)) members.unshift(...open.splice(i, 1));
    clusters.push({ primary, members });
  }
  return clusters;
}

// ---------- Candidates ----------

function suggestSlug(doc, taken) {
  let text = doc.title.replace(/\([^)]*\)/g, ' ').replace(/(\d),(?=\d{3})/g, '$1');
  const [head, ...rest] = text.split(/\s-\s|:\s|\s\|\s/);
  const headTokens = tokenize(head);
  // "The Hyperfirm - Logan Allen" keeps the head. "brainstormity: Jev bot" drops the author prefix.
  if (rest.length && headTokens.length) text = headTokens.every((t) => doc.authorTokens.has(t)) ? rest.join(' ') : head;
  const slugify = (s) => s.normalize('NFKD').toLowerCase().replace(/['’\u0300-\u036f]/g, '').split(/[^a-z0-9]+/).filter(Boolean);
  let parts = slugify(text);
  // Titles in other scripts leave only stray ASCII behind, so use the filename.
  if (parts.join('').length < 4 || /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}\p{Script=Cyrillic}\p{Script=Arabic}]/u.test(text)) parts = doc.slug.toLowerCase().split('-').filter((t) => t && !doc.authorTokens.has(t));
  parts = parts.slice(0, 7);
  while (parts.length > 2 && (STOP.has(parts.at(-1)) || parts.at(-1).length === 1)) parts.pop();
  const base = parts.join('-') || slugify(doc.stem).join('-') || 'untitled';
  let slug = base;
  for (let n = 2; taken.has(slug); n++) slug = `${base}-${n}`;
  taken.add(slug);
  return slug;
}

function toCandidate({ primary, members }, topic) {
  const { doc, breakdown, matches, pillars, flags } = primary;
  const { distinct, repeats } = splitRepeats({ primary, members });
  const clusterCount = distinct.length + 1;
  const bonus = clusterCount >= 3 ? 7 : clusterCount === 2 ? 4 : 0;
  const scoreBreakdown = { ...breakdown, signal: Math.min(15, breakdown.signal + bonus) };
  return {
    title: doc.title,
    author: doc.author,
    url: doc.url,
    longFormUrl: doc.longFormUrl || null,
    captured: doc.captured || null,
    updated: doc.updated || null,
    kind: doc.kind,
    category: categorize(doc, clusterCount),
    score: total(scoreBreakdown),
    scoreBreakdown,
    ...(topic ? { topicMatch: primary.topicMatch } : {}),
    matchedProjects: matches.map((m) => m.slug),
    pillars,
    flags,
    why: doc.why,
    tags: doc.tags,
    serves: doc.serves,
    streamSafe: doc.streamSafe,
    stats: {
      rawBytes: doc.rawBytes, proseWords: doc.proseWords, codeRatio: doc.codeRatio,
      headingCount: doc.headingCount, externalUrlCount: doc.externalUrls.length, isXArticle: doc.isXArticle,
    },
    clusterCount,
    relatedFiles: [...distinct, ...repeats].slice(0, 6).map((m) => m.doc.file),
    file: tildePath(doc.path),
    publicProjects: matches.filter((m) => m.streamSafe).map((m) => m.slug),
    doc,
  };
}

function scout(opts) {
  let dir = BOOKMARK_DIRS.find((d) => existsSync(d));
  if (opts.bookmarksDir) dir = expandHome(opts.bookmarksDir);
  if (!dir || !existsSync(dir) || !statSync(dir).isDirectory()) fail(`Bookmarks folder not found: ${dir || BOOKMARK_DIRS.join(', ')}`);

  const today = new Date();
  const now = Date.UTC(today.getFullYear(), today.getMonth(), today.getDate());
  const docs = [...loadDocs(dir, 'bookmark'), ...(opts.includeConcepts ? loadDocs(CONCEPTS_DIR, 'concept') : [])];
  const covered = opts.includeCovered ? null : loadCovered();
  const excludedCounts = { unreadable: 0, confidential: 0, parked: 0, covered: 0, thin: 0 };
  const filteredCounts = { undated: 0, outsideWindow: 0, offTopic: 0 };

  const kept = docs.filter((doc) => {
    if (doc.unreadable) return void excludedCounts.unreadable++;
    if (opts.days && !doc.captured) return void filteredCounts.undated++;
    if (opts.days && (now - Date.parse(doc.captured)) / DAY_MS > opts.days) return void filteredCounts.outsideWindow++;
    if (isConfidential(doc)) return void excludedCounts.confidential++;
    if (isParked(doc)) return void excludedCounts.parked++;
    if (covered && isCovered(doc, covered)) return void excludedCounts.covered++;
    if (opts.topic && !matchTopic(doc, opts.topic)) return void filteredCounts.offTopic++;
    return true;
  });

  addClusterKeys(docs.filter((d) => !d.unreadable));
  const context = {
    projects: loadProjects(), days: opts.days, now,
    neutralTypes: opts.allTypes || SHOWCASE_TOPIC.test(opts.topic),
  };
  // With --topic, notes about the topic come before notes that only mention it in the body. This has to
  // happen before clustering too, or a body mention with a higher score absorbs a title or tag match.
  const tier = (c) => (c.topicMatch === 'body' ? 1 : 0);
  const scored = kept
    .map((doc) => ({ doc, topicMatch: matchTopic(doc, opts.topic), ...scoreDoc(doc, context) }))
    .sort((a, b) => tier(a) - tier(b) || total(b.breakdown) - total(a.breakdown) || a.doc.file.localeCompare(b.doc.file));

  // Thin notes are judged after clustering, because a second source saves them. A repeat capture does not, unless it is fuller.
  const hasSubstance = ({ doc }) => doc.proseWords >= MIN_PROSE_WORDS || doc.linksLongForm;
  const clusters = cluster(scored).filter((c) => {
    if (opts.allTypes || splitRepeats(c).distinct.length || [c.primary, ...c.members].some(hasSubstance)) return true;
    excludedCounts.thin++;
    return false;
  });

  const ranked = clusters
    .map((c) => toCandidate(c, opts.topic))
    .sort((a, b) => tier(a) - tier(b) || b.score - a.score || a.file.localeCompare(b.file));
  const taken = new Set();
  const candidates = ranked.slice(0, opts.limit).map((c, i) => ({ rank: i + 1, ...c, suggestedSlug: suggestSlug(c.doc, taken) }));
  return {
    generated: `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`,
    window: opts.days ? `last ${opts.days} days` : 'all time',
    days: opts.days, topic: opts.topic || null, source: tildePath(dir),
    scanned: docs.length, totalCandidates: ranked.length, excludedCounts, filteredCounts, candidates,
  };
}

// ---------- Output ----------

const breakdownText = (b) => `depth ${b.depth}/35, fit ${b.fit}/30, proof ${b.proof}/20, signal ${b.signal}/15`;

function toTerminal(report) {
  const e = report.excludedCounts;
  const out = [
    `Anchor Scout: ${report.window}${report.topic ? `, topic "${clean(report.topic)}"` : ''}`,
    `Showing ${report.candidates.length} of ${report.totalCandidates} candidates from ${report.scanned} notes in ${report.source}`,
    `Excluded: ${e.confidential} confidential, ${e.parked} parked, ${e.covered} already covered, ${e.thin} thin, ${e.unreadable} unreadable`,
  ];
  if (!report.candidates.length) out.push('', 'Nothing matched. Try a longer window (--days 0), --all-types or --include-covered.');
  for (const c of report.candidates) {
    out.push('', `${c.rank}. [${c.score}] ${c.title}`);
    out.push(`   ${[c.category, c.author, c.captured, `${c.stats.proseWords} words`].filter(Boolean).join(' | ')}`);
    out.push(`   Score:   ${breakdownText(c.scoreBreakdown)}${c.flags.length ? ` (down-ranked: ${c.flags.join(', ')})` : ''}`);
    out.push(`   Proof:   ${c.matchedProjects.join(', ') || 'none'}`);
    if (c.why) out.push(`   Why:     ${c.why}`);
    if (c.url) out.push(`   Source:  ${clean(c.url)}`);
    if (c.longFormUrl && c.longFormUrl !== c.url) out.push(`   Article: ${clean(c.longFormUrl)}`);
    out.push(`   File:    ${c.file}`);
    if (c.relatedFiles.length) out.push(`   Related: ${c.relatedFiles.join('\n            ')}`);
    out.push(`   Seed:    /blog-note seed ${c.suggestedSlug}`);
  }
  return out.join('\n');
}

function toQueue(report) {
  const esc = (s) => clean(s).replace(/([\\`*_[\]<>|])/g, '\\$1');
  const out = [
    '# Anchor queue', '',
    `Generated ${report.generated} by \`bun run scout\` (${report.window}${report.topic ? `, topic: ${esc(report.topic)}` : ''}).`,
    'Local queue, gitignored. Do not force-add or commit it: this repo is public.',
    'Private notes and private project names are left out. Run the command to see them.',
  ];
  if (!report.candidates.length) out.push('', 'No candidates matched.');
  for (const c of report.candidates) {
    out.push('', `## ${c.rank}. ${esc(c.title)}`, '');
    out.push(`- **Score:** ${c.score}/100 (${breakdownText(c.scoreBreakdown)})`);
    out.push(`- **Category:** ${c.category}`);
    if (c.author) out.push(`- **Author:** ${esc(c.author)}`);
    if (c.url) out.push(`- **Source:** <${clean(c.url)}>`);
    if (c.longFormUrl && c.longFormUrl !== c.url) out.push(`- **Article:** <${clean(c.longFormUrl)}>`);
    out.push(`- **Captured:** ${c.captured || 'undated'}, ${c.stats.proseWords} words`);
    if (c.publicProjects.length) out.push(`- **Proof:** ${c.publicProjects.join(', ')}`);
    out.push(`- **Vault note:** \`${basename(c.file)}\``);
    if (c.relatedFiles.length) out.push(`- **Related:** ${c.relatedFiles.map((f) => `\`${f}\``).join(', ')}`);
    out.push(`- **Next:** \`/blog-note seed ${c.suggestedSlug}\``);
  }
  return `${out.join('\n')}\n`;
}

function main() {
  const opts = parseArgs(process.argv.slice(2));
  // Closing the pipe early, as `| head` does, is not an error.
  process.stdout.on('error', (error) => process.exit(error.code === 'EPIPE' ? 0 : 1));
  const report = scout(opts);
  if (opts.writeQueue) {
    mkdirSync(dirname(QUEUE_PATH), { recursive: true });
    writeFileSync(QUEUE_PATH, toQueue(report));
    console.error(`Wrote ${relative(ROOT, QUEUE_PATH)}. It is a local, gitignored file: do not force-add or commit it to this public repo.`);
  }
  if (opts.json) {
    const candidates = report.candidates.map(({ doc, publicProjects, ...rest }) => rest);
    // Titles are already clean. Escaping covers a dash inside a URL or filename without changing the value.
    console.log(JSON.stringify({ ...report, candidates }, null, 2).replaceAll('\u2014', '\\u2014'));
  } else {
    console.log(toTerminal(report).replaceAll('\u2014', '-'));
  }
}

main();

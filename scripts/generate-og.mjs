#!/usr/bin/env node
/**
 * Generate crisp 1200x630 Open Graph PNGs (default + per-post + per-product)
 * and matching Cobalt + Cream favicons/apple-touch-icon.
 *
 * Run: bun run og
 */
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { execFileSync } from 'node:child_process';
import sharp from 'sharp';

const ROOT = path.resolve(import.meta.dirname, '..');
const PUBLIC = path.join(ROOT, 'public');
const OG_DIR = path.join(PUBLIC, 'og');
fs.mkdirSync(OG_DIR, { recursive: true });

function findBrowser() {
  const pwRoot = path.join(os.homedir(), 'Library/Caches/ms-playwright');
  if (fs.existsSync(pwRoot)) {
    const dirs = fs.readdirSync(pwRoot).filter((d) => d.startsWith('chromium_headless_shell-')).sort();
    for (const d of dirs.reverse()) {
      for (const sub of ['chrome-headless-shell-mac-arm64', 'chrome-headless-shell-mac-x64', 'chrome-linux']) {
        const p = path.join(pwRoot, d, sub, 'chrome-headless-shell');
        if (fs.existsSync(p)) return p;
      }
    }
  }
  const chrome = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
  if (fs.existsSync(chrome)) return chrome;
  throw new Error('No headless Chromium/Chrome found for OG rendering.');
}

const BROWSER = findBrowser();

const CAT_MARK_SVG = `<svg width="34" height="31" viewBox="0 0 32 28" fill="currentColor" aria-hidden="true"><path fill-rule="evenodd" d="M3 1 11 6Q16 4.5 21 6L29 1 30 15Q30 26 16 26T2 15ZM8.4 13Q11 12.5 13 15L12 18Q8.4 17 8.4 13M23.6 13Q21 12.5 19 15L20 18Q23.6 17 23.6 13M14 19H18L16 21Z"/></svg>`;

function esc(s) {
  return String(s)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
}

function parseFrontmatter(filePath) {
  const raw = fs.readFileSync(filePath, 'utf8');
  const m = raw.match(/^---\r?\n([\s\S]*?)\r?\n---/);
  if (!m) return {};
  const data = {};
  for (const line of m[1].split(/\r?\n/)) {
    const kv = line.match(/^([A-Za-z0-9_]+):\s*(.+)$/);
    if (!kv) continue;
    let val = kv[2].trim();
    if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
      val = val.slice(1, -1);
    }
    data[kv[1]] = val;
  }
  return data;
}

const KIND_LABELS = {
  essay: 'ESSAY',
  'build-log': 'BUILD LOG',
  'study-note': 'STUDY NOTE',
  guide: 'GUIDE',
};

async function buildHalftoneCatDataUri() {
  const imgPath = path.join(PUBLIC, 'img/cat-serious.jpg');
  const { data, info } = await sharp(imgPath).greyscale().resize(280, 330, { fit: 'cover' }).raw().toBuffer({ resolveWithObject: true });
  const step = 4.2;
  const maxR = 2.05;
  const circles = [];
  for (let y = step / 2; y < info.height; y += step) {
    for (let x = step / 2; x < info.width; x += step) {
      const ix = Math.min(info.width - 1, Math.round(x));
      const iy = Math.min(info.height - 1, Math.round(y));
      const lum = data[iy * info.width + ix] / 255;
      if (lum < 0.16) continue;
      // Soft edge fade along bottom and left
      const fadeL = Math.min(1, x / 22);
      const fadeR = Math.min(1, (info.width - x) / 14);
      const r = maxR * Math.pow((lum - 0.14) / 0.86, 0.85) * fadeL * fadeR;
      if (r < 0.35) continue;
      circles.push(`<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${r.toFixed(2)}"/>`);
    }
  }
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${info.width} ${info.height}"><g fill="#F3EBD8">${circles.join('')}</g></svg>`;
  return `data:image/svg+xml;base64,${Buffer.from(svg).toString('base64')}`;
}

function homeCardHtml(catUri) {
  return `<!doctype html><html><head><meta charset="utf-8">
  <link rel="preconnect" href="https://fonts.googleapis.com">
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
  <link href="https://fonts.googleapis.com/css2?family=Inter+Tight:wght@300;500;600&family=JetBrains+Mono:wght@400;500&display=swap" rel="stylesheet">
  <style>
    * { box-sizing: border-box; margin: 0; padding: 0; }
    html, body { width: 1200px; height: 630px; overflow: hidden; background: #0A3FD8; color: #F3EBD8; font-family: 'Inter Tight', -apple-system, sans-serif; -webkit-font-smoothing: antialiased; }
    .card { position: relative; width: 1200px; height: 630px; padding: 54px 68px; display: flex; flex-direction: column; justify-content: space-between;
      background: radial-gradient(75% 85% at 86% 65%, rgba(91,134,255,0.28), transparent 68%), #0A3FD8; }
    .top { display: flex; align-items: center; justify-content: space-between; border-bottom: 1px solid rgba(243,235,216,0.22); padding-bottom: 24px; z-index: 2; }
    .brand { display: flex; align-items: center; gap: 14px; font-size: 30px; font-weight: 500; letter-spacing: -0.025em; }
    .url { font-family: 'JetBrains Mono', monospace; font-size: 16px; letter-spacing: 0.08em; text-transform: uppercase; opacity: 0.85; }
    .mid { max-width: 720px; z-index: 2; }
    h1 { font-size: 108px; font-weight: 300; line-height: 0.96; letter-spacing: -0.045em; margin-bottom: 26px; }
    p { font-size: 30px; line-height: 1.38; color: rgba(243,235,216,0.92); max-width: 660px; font-weight: 400; }
    .foot { display: flex; align-items: center; gap: 28px; font-family: 'JetBrains Mono', monospace; font-size: 15px; letter-spacing: 0.09em; text-transform: uppercase; color: rgba(243,235,216,0.8); z-index: 2; }
    .dot { display: inline-block; width: 8px; height: 8px; border-radius: 50%; background: #F3EBD8; margin-right: 10px; vertical-align: 1px; }
    .cat { position: absolute; right: 34px; bottom: -18px; width: 410px; height: auto; pointer-events: none; z-index: 1; opacity: 0.96; }
  </style></head><body>
    <div class="card">
      <div class="top">
        <div class="brand">${CAT_MARK_SVG}<span>alex yao</span></div>
        <div class="url">alexyao.me</div>
      </div>
      <div class="mid">
        <h1>Hi, I'm Alex.</h1>
        <p>Writing on AI-native games, multi-agent studios, and what actually survives real players.</p>
      </div>
      <div class="foot">
        <span><i class="dot"></i>Aineko Games</span>
        <span><i class="dot"></i>Glass Rocket</span>
        <span><i class="dot"></i>Writing &amp; Store</span>
      </div>
      <img class="cat" src="${catUri}" alt="">
    </div>
  </body></html>`;
}

function articleCardHtml({ title, subtitle, kicker, sectionLabel, catUri }) {
  const titleSize = title.length > 54 ? 54 : title.length > 38 ? 64 : 74;
  return `<!doctype html><html><head><meta charset="utf-8">
  <link rel="preconnect" href="https://fonts.googleapis.com">
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
  <link href="https://fonts.googleapis.com/css2?family=Inter+Tight:wght@400;500;600&family=JetBrains+Mono:wght@400;500&display=swap" rel="stylesheet">
  <style>
    * { box-sizing: border-box; margin: 0; padding: 0; }
    html, body { width: 1200px; height: 630px; overflow: hidden; background: #FAF7F0; color: #11162B; font-family: 'Inter Tight', -apple-system, sans-serif; -webkit-font-smoothing: antialiased; }
    .wrap { width: 1200px; height: 630px; display: flex; flex-direction: column; }
    .bar { height: 92px; background: #0A3FD8; color: #F3EBD8; padding: 0 68px; display: flex; align-items: center; justify-content: space-between; flex: none; }
    .brand { display: flex; align-items: center; gap: 13px; font-size: 27px; font-weight: 500; letter-spacing: -0.025em; }
    .url { font-family: 'JetBrains Mono', monospace; font-size: 16px; letter-spacing: 0.08em; text-transform: uppercase; opacity: 0.88; }
    .body { position: relative; flex: 1; padding: 54px 68px 48px; display: flex; flex-direction: column; justify-content: space-between;
      background-image: radial-gradient(rgba(10,63,216,0.11) 1px, transparent 1px); background-size: 22px 22px; background-position: 10px 10px; }
    .body::before { content: ""; position: absolute; inset: 0; background: linear-gradient(100deg, #FAF7F0 60%, rgba(250,247,240,0.45) 100%); pointer-events: none; }
    .content { position: relative; z-index: 2; max-width: 860px; }
    .pills { display: flex; align-items: center; gap: 12px; margin-bottom: 24px; font-family: 'JetBrains Mono', monospace; font-size: 15px; font-weight: 500; letter-spacing: 0.08em; text-transform: uppercase; }
    .pill-main { background: #0A3FD8; color: #F3EBD8; padding: 7px 14px; border-radius: 999px; }
    .pill-sub { background: rgba(10,63,216,0.09); color: #0A3FD8; padding: 7px 14px; border-radius: 6px; }
    h1 { font-size: ${titleSize}px; font-weight: 600; line-height: 1.07; letter-spacing: -0.03em; color: #11162B; margin-bottom: 22px; }
    p { font-size: 26px; line-height: 1.4; color: #4A526B; max-width: 780px; }
    .foot { position: relative; z-index: 2; display: flex; align-items: center; justify-content: space-between; border-top: 1px solid #DDD5C7; padding-top: 22px; font-family: 'JetBrains Mono', monospace; font-size: 15px; letter-spacing: 0.06em; text-transform: uppercase; color: #5A647F; }
    .cat-badge { position: absolute; right: 64px; bottom: 112px; width: 204px; height: 204px; border-radius: 18px; background: #0A3FD8; overflow: hidden; z-index: 2; box-shadow: 0 18px 40px -16px rgba(10,63,216,0.42); display: flex; align-items: flex-end; justify-content: center; }
    .cat-badge img { width: 192px; height: auto; margin-bottom: -10px; }
  </style></head><body>
    <div class="wrap">
      <div class="bar">
        <div class="brand">${CAT_MARK_SVG}<span>alex yao</span></div>
        <div class="url">alexyao.me</div>
      </div>
      <div class="body">
        <div class="content">
          <div class="pills">
            <span class="pill-main">${esc(kicker)}</span>
            <span class="pill-sub">${esc(sectionLabel)}</span>
          </div>
          <h1>${esc(title)}</h1>
          <p>${esc(subtitle)}</p>
        </div>
        <div class="cat-badge"><img src="${catUri}" alt=""></div>
        <div class="foot">
          <span>Alex Yao · Aineko Games &amp; Glass Rocket</span>
          <span>Read on alexyao.me</span>
        </div>
      </div>
    </div>
  </body></html>`;
}

function renderHtmlToPng(html, outPath) {
  const tmpHtml = path.join(os.tmpdir(), `og-${process.pid}-${Math.random().toString(36).slice(2)}.html`);
  fs.writeFileSync(tmpHtml, html, 'utf8');
  try {
    execFileSync(BROWSER, [
      '--headless',
      '--disable-gpu',
      '--hide-scrollbars',
      '--window-size=1200,630',
      '--virtual-time-budget=4000',
      `--screenshot=${outPath}`,
      `file://${tmpHtml}`,
    ], { stdio: 'ignore' });
  } finally {
    if (fs.existsSync(tmpHtml)) fs.unlinkSync(tmpHtml);
  }
}

async function generateFavicons() {
  const svgPath = path.join(PUBLIC, 'favicon.svg');
  await sharp(svgPath).resize(512, 512).png().toFile(path.join(PUBLIC, 'favicon-src.png'));
  await sharp(svgPath).resize(180, 180).png().toFile(path.join(PUBLIC, 'apple-touch-icon.png'));
  // Minimal 32x32 PNG-in-ICO container (supported by all modern browsers)
  const png32 = await sharp(svgPath).resize(32, 32).png().toBuffer();
  const header = Buffer.alloc(22);
  header.writeUInt16LE(0, 0); // reserved
  header.writeUInt16LE(1, 2); // type ICO
  header.writeUInt16LE(1, 4); // count
  header.writeUInt8(32, 6);   // width
  header.writeUInt8(32, 7);   // height
  header.writeUInt8(0, 8);    // color palette
  header.writeUInt8(0, 9);    // reserved
  header.writeUInt16LE(1, 10); // planes
  header.writeUInt16LE(32, 12); // bpp
  header.writeUInt32LE(png32.length, 14);
  header.writeUInt32LE(22, 18);
  fs.writeFileSync(path.join(PUBLIC, 'favicon.ico'), Buffer.concat([header, png32]));
  console.log('Generated favicons (favicon.svg, favicon-src.png, apple-touch-icon.png, favicon.ico)');
}

async function main() {
  const catUri = await buildHalftoneCatDataUri();

  // 1. Default homepage OG image (PNG + JPG fallback for any legacy cached links)
  const defaultPng = path.join(PUBLIC, 'og-image.png');
  renderHtmlToPng(homeCardHtml(catUri), defaultPng);
  await sharp(defaultPng).jpeg({ quality: 92 }).toFile(path.join(PUBLIC, 'og-image.jpg'));
  console.log('Generated public/og-image.png and public/og-image.jpg');

  // 2. Per-writing OG images
  const writingDir = path.join(ROOT, 'src/content/writing');
  for (const file of fs.readdirSync(writingDir).filter((f) => f.endsWith('.md')).sort()) {
    const slug = file.replace(/\.md$/, '');
    const fm = parseFrontmatter(path.join(writingDir, file));
    const kicker = KIND_LABELS[fm.kind] || 'WRITING';
    const sectionLabel = fm.section === 'guides' ? 'SETUP GUIDE' : 'AI + GAMES';
    const outPath = path.join(OG_DIR, `${slug}.png`);
    renderHtmlToPng(
      articleCardHtml({
        title: fm.title || slug,
        subtitle: fm.description || '',
        kicker,
        sectionLabel,
        catUri,
      }),
      outPath,
    );
    console.log(`Generated public/og/${slug}.png`);
  }

  // 3. Per-product OG images
  const storeDir = path.join(ROOT, 'src/content/store');
  if (fs.existsSync(storeDir)) {
    for (const file of fs.readdirSync(storeDir).filter((f) => f.endsWith('.md')).sort()) {
      const slug = file.replace(/\.md$/, '');
      const fm = parseFrontmatter(path.join(storeDir, file));
      const kicker = fm.status === 'live' ? `STORE · ${fm.price || 'LIVE'}` : 'STORE · WAITLIST';
      const outPath = path.join(OG_DIR, `${slug}.png`);
      renderHtmlToPng(
        articleCardHtml({
          title: fm.title || slug,
          subtitle: fm.tagline || fm.description || '',
          kicker,
          sectionLabel: 'STUDIO STORE',
          catUri,
        }),
        outPath,
      );
      console.log(`Generated public/og/${slug}.png`);
    }
  }

  // 4. Cobalt + cream favicons
  await generateFavicons();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});

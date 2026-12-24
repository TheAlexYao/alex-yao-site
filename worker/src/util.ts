// Crypto, validation, and HTTP helpers. Web Crypto and Fetch only.

const encoder = new TextEncoder();

export async function sha256Hex(input: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', encoder.encode(input));
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, '0')).join('');
}

/** 32 random bytes as base64url (43 characters, no padding). */
export function randomToken(bytes = 32): string {
  const raw = crypto.getRandomValues(new Uint8Array(bytes));
  let binary = '';
  for (const byte of raw) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export const TOKEN_RE = /^[A-Za-z0-9_-]{43}$/;

type SubtleWithCompare = SubtleCrypto & { timingSafeEqual?: (a: ArrayBuffer | ArrayBufferView, b: ArrayBuffer | ArrayBufferView) => boolean };

/**
 * Constant-time string comparison. Both sides are hashed first so the
 * comparison always runs over two 32-byte digests, whatever the input lengths.
 * Uses the Workers-native crypto.subtle.timingSafeEqual; the loop is only a
 * fallback for test runtimes (Bun) that lack it.
 */
export async function safeEqual(a: string, b: string): Promise<boolean> {
  const [ha, hb] = await Promise.all([
    crypto.subtle.digest('SHA-256', encoder.encode(a)),
    crypto.subtle.digest('SHA-256', encoder.encode(b)),
  ]);
  const subtle = crypto.subtle as SubtleWithCompare;
  if (typeof subtle.timingSafeEqual === 'function') return subtle.timingSafeEqual(ha, hb);
  const x = new Uint8Array(ha);
  const y = new Uint8Array(hb);
  let diff = 0;
  for (let i = 0; i < x.length; i++) diff |= x[i]! ^ y[i]!;
  return diff === 0;
}

// ------------------------------------------------------------- validation

const LOCAL_RE = /^[a-z0-9!#$%&'*+/=?^_`{|}~-]+(?:\.[a-z0-9!#$%&'*+/=?^_`{|}~-]+)*$/;
const LABEL_RE = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/;

/** Trim, lowercase, and check an address. Returns null when it is not a sane address. */
export function normalizeEmail(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const email = value.trim().toLowerCase();
  if (email.length < 6 || email.length > 254) return null;
  const at = email.lastIndexOf('@');
  if (at < 1 || at !== email.indexOf('@')) return null;
  const local = email.slice(0, at);
  const domain = email.slice(at + 1);
  if (local.length > 64 || !LOCAL_RE.test(local)) return null;
  const labels = domain.split('.');
  if (labels.length < 2 || !labels.every((label) => LABEL_RE.test(label))) return null;
  if (!/^[a-z]{2,63}$/.test(labels[labels.length - 1]!)) return null;
  return email;
}

export const SLUG_RE = /^[a-z0-9:_-]{1,64}$/;
export const BROADCAST_SLUG_RE = /^[a-z0-9][a-z0-9-]{0,99}$/;

/** undefined when absent or empty, null when present but invalid, else the slug. */
export function optionalSlug(value: unknown): string | undefined | null {
  if (value === undefined || value === null || value === '') return undefined;
  if (typeof value !== 'string') return null;
  const slug = value.trim().toLowerCase();
  return SLUG_RE.test(slug) ? slug : null;
}

export function parseTags(json: string | null | undefined): string[] {
  try {
    const value: unknown = JSON.parse(json ?? '[]');
    return Array.isArray(value) ? value.filter((tag): tag is string => typeof tag === 'string') : [];
  } catch {
    return [];
  }
}

export function mergeTag(json: string | null | undefined, tag: string | null | undefined): string {
  const tags = parseTags(json);
  if (tag && !tags.includes(tag) && tags.length < 50) tags.push(tag);
  return JSON.stringify(tags);
}

/** Consent scopes. A signup with no tag is a newsletter signup. */
export const NEWSLETTER_TAG = 'newsletter';
export const STORE_TAG = 'store';
export const PRODUCT_PREFIX = 'product:';
/** Names used before /kits/ became /store/. Subscribers confirmed under them are still in D1. */
const LEGACY_STORE_TAG = 'kits';
const LEGACY_PRODUCT_PREFIX = 'kit:';
/** Products whose slug also changed in the move: old kit slug -> store slug. */
const RENAMED_PRODUCTS: Record<string, string> = {
  'ai-game-studio-kit': 'ai-game-studio-setup',
  'roblox-drop-playbook': 'roblox-validation-system',
  'personal-agent-os-blueprint': 'personal-agent-os-setup',
};

/** The current name of a scope: kits -> store, kit:<old slug> -> product:<new slug>. Others are unchanged. */
export function canonicalTag(tag: string): string {
  if (tag === LEGACY_STORE_TAG) return STORE_TAG;
  if (!tag.startsWith(LEGACY_PRODUCT_PREFIX)) return tag;
  const slug = tag.slice(LEGACY_PRODUCT_PREFIX.length);
  return PRODUCT_PREFIX + (Object.hasOwn(RENAMED_PRODUCTS, slug) ? RENAMED_PRODUCTS[slug] : slug);
}

/** Every stored spelling of the same scope, current name first. */
export function equivalentTags(tag: string): string[] {
  const current = canonicalTag(tag);
  if (current === STORE_TAG) return [STORE_TAG, LEGACY_STORE_TAG];
  if (!current.startsWith(PRODUCT_PREFIX)) return [current];
  const slug = current.slice(PRODUCT_PREFIX.length);
  const oldSlugs = Object.keys(RENAMED_PRODUCTS).filter((old) => RENAMED_PRODUCTS[old] === slug);
  return [current, ...[slug, ...oldSlugs].map((name) => LEGACY_PRODUCT_PREFIX + name)];
}

// ------------------------------------------------------------------- HTTP

const BASE_HEADERS: Record<string, string> = {
  'Cache-Control': 'no-store',
  'X-Content-Type-Options': 'nosniff',
  // Confirm and unsubscribe tokens live in URLs: never leak them in a Referer.
  'Referrer-Policy': 'no-referrer',
};

export function json(body: unknown, status = 200, extra: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...BASE_HEADERS, 'Content-Type': 'application/json; charset=utf-8', ...extra },
  });
}

export function html(markup: string, status = 200): Response {
  return new Response(markup, {
    status,
    headers: {
      ...BASE_HEADERS,
      'Content-Type': 'text/html; charset=utf-8',
      'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'; img-src data:; base-uri 'none'; form-action 'self'; frame-ancestors 'none'",
      'X-Robots-Tag': 'noindex',
    },
  });
}

export function allowedOrigins(env: { ALLOWED_ORIGINS: string }): string[] {
  return env.ALLOWED_ORIGINS.split(',')
    .map((origin) => origin.trim())
    .filter(Boolean);
}

export function corsHeaders(origin: string): Record<string, string> {
  return {
    'Access-Control-Allow-Origin': origin,
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type',
    'Access-Control-Max-Age': '86400',
  };
}

export function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export const nowIso = () => new Date().toISOString();

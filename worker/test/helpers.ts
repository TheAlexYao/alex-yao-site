// Test doubles: a D1 binding backed by in-memory SQLite (running the real
// migration) and a fetch mock that records Resend calls.

import { Database } from 'bun:sqlite';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import worker from '../src/index';
import { randomToken } from '../src/util';
import type { D1Database, D1PreparedStatement, D1Result, Env, ExecutionContext } from '../src/types';

const MIGRATION = readFileSync(join(import.meta.dir, '..', 'migrations', '0001_init.sql'), 'utf8');

type SqlValue = string | number | bigint | boolean | null | Uint8Array;

export function createD1(): D1Database & { raw: Database } {
  const raw = new Database(':memory:');
  raw.exec(MIGRATION);
  const clean = (values: unknown[]): SqlValue[] =>
    values.map((value) => {
      if (value === undefined) throw new Error('D1 does not accept undefined bind values');
      return value as SqlValue;
    });
  const statement = (sql: string, params: SqlValue[] = []): D1PreparedStatement => ({
    bind: (...values: unknown[]) => statement(sql, clean(values)),
    first: async <T>() => (raw.query(sql).get(...params) as T | null) ?? null,
    all: async <T>() => ({ results: raw.query(sql).all(...params) as T[], success: true, meta: {} }) as D1Result<T>,
    run: async <T>() => {
      const result = raw.query(sql).run(...params);
      return { results: [] as T[], success: true, meta: { changes: result.changes, last_row_id: Number(result.lastInsertRowid) } };
    },
  });
  return {
    raw,
    prepare: (sql: string) => statement(sql),
    batch: async <T>(statements: D1PreparedStatement[]) => Promise.all(statements.map((s) => s.run<T>())),
  };
}

export interface ResendCall {
  url: string;
  headers: Record<string, string>;
  body: any;
}

export interface Harness {
  env: Env;
  db: Database;
  calls: ResendCall[];
  failNext: (status?: number) => void;
  /** Runs on every Resend call (0-based index); return a status code to fail that call. */
  onResend: ((call: ResendCall, index: number) => number | void) | null;
  request: (path: string, init?: RequestInit & { ip?: string }) => Promise<Response>;
  restore: () => void;
}

export const ADMIN_TOKEN = 'test-admin-token-0123456789abcdef';
export const SITE_ORIGIN = 'https://www.alexyao.me';

export function setup(overrides: Partial<Env> = {}): Harness {
  const d1 = createD1();
  const env: Env = {
    DB: d1,
    ALLOWED_ORIGINS: 'https://www.alexyao.me,https://alexyao.me,http://localhost:4321,http://127.0.0.1:4321',
    SITE_URL: 'https://www.alexyao.me',
    PUBLIC_BASE_URL: 'https://list.ainekolabs.com',
    FROM_EMAIL: 'Alex Yao <notes@alexyao.me>',
    REPLY_TO: 'hi@alexyao.me',
    RESEND_API_KEY: 're_test_key',
    LIST_ADMIN_TOKEN: ADMIN_TOKEN,
    ...overrides,
  };
  const calls: ResendCall[] = [];
  let failStatus: number | null = null;
  const realFetch = globalThis.fetch;
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
    if (!url.startsWith('https://api.resend.com/')) throw new Error(`Unexpected fetch to ${url}`);
    const headers: Record<string, string> = {};
    new Headers(init?.headers).forEach((value, key) => (headers[key] = value));
    const body = JSON.parse(String(init?.body ?? 'null'));
    const call = { url, headers, body };
    calls.push(call);
    const hooked = harness.onResend?.(call, calls.length - 1);
    if (typeof hooked === 'number') return new Response(JSON.stringify({ message: 'failed' }), { status: hooked });
    if (failStatus !== null) {
      const status = failStatus;
      failStatus = null;
      return new Response(JSON.stringify({ message: 'failed' }), { status });
    }
    const data = Array.isArray(body) ? { data: body.map((_, i) => ({ id: `email_${calls.length}_${i}` })) } : { id: `email_${calls.length}` };
    return new Response(JSON.stringify(data), { status: 200, headers: { 'Content-Type': 'application/json' } });
  }) as typeof fetch;

  const ctx: ExecutionContext = { waitUntil: () => undefined };
  const request = (path: string, init: RequestInit & { ip?: string } = {}) => {
    const { ip = '203.0.113.7', ...rest } = init;
    const headers = new Headers(rest.headers);
    headers.set('CF-Connecting-IP', ip);
    return worker.fetch(new Request(`https://list.ainekolabs.com${path}`, { ...rest, headers }), env, ctx);
  };
  const harness: Harness = {
    env,
    db: d1.raw,
    calls,
    failNext: (status = 500) => (failStatus = status),
    onResend: null,
    request,
    restore: () => (globalThis.fetch = realFetch),
  };
  return harness;
}

export const subscribeJson = (h: Harness, body: Record<string, unknown>, ip?: string) =>
  h.request('/subscribe', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Origin: SITE_ORIGIN },
    body: JSON.stringify(body),
    ip,
  });

/** Pull the confirm token out of the last confirmation email. */
export function lastConfirmToken(h: Harness): string {
  const call = [...h.calls].reverse().find((c) => c.url.endsWith('/emails') && /\/confirm\?token=/.test(c.body?.text ?? ''));
  if (!call) throw new Error('No confirmation email sent');
  return decodeURIComponent(/\/confirm\?token=([A-Za-z0-9_%-]+)/.exec(call.body.text)![1]!);
}

export const row = (h: Harness, email: string) =>
  h.db.query('SELECT * FROM subscribers WHERE email = ?').get(email) as Record<string, any> | null;

export const admin = (h: Harness, path: string, body?: unknown, token: string | null = ADMIN_TOKEN) =>
  h.request(path, {
    method: body === undefined ? 'GET' : 'POST',
    headers: {
      ...(token !== null ? { Authorization: `Bearer ${token}` } : {}),
      ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });

/** POST url-encoded form fields, as a browser form or a mail client's one-click unsubscribe does. */
export const postForm = (h: Harness, path: string, fields: Record<string, string>) =>
  h.request(path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams(fields).toString(),
  });

/** The confirm button: POST /confirm with the token in the form body. */
export const confirmPost = (h: Harness, token: string) => postForm(h, '/confirm', { token });

/** Insert active subscribers directly (bypassing rate limits) for broadcast tests. */
export function seedActive(h: Harness, count: number, tags: string[] = ['newsletter'], prefix = 'seed'): string[] {
  const emails: string[] = [];
  const insert = h.db.query(
    `INSERT INTO subscribers (email, status, source, tags_json, unsub_token, created_at, confirmed_at)
     VALUES (?, 'active', 'seed', ?, ?, ?, ?)`,
  );
  const now = new Date().toISOString();
  for (let i = 0; i < count; i++) {
    const email = `${prefix}${i}@example.com`;
    insert.run(email, JSON.stringify(tags), randomToken(), now, now);
    emails.push(email);
  }
  return emails;
}

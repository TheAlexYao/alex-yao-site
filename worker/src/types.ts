// Minimal D1 and Worker types, so the Worker needs no npm packages at all.
// They match the subset of the Cloudflare D1 API this Worker uses.

export interface D1Meta {
  changes?: number;
  last_row_id?: number;
}

export interface D1Result<T = Record<string, unknown>> {
  results: T[];
  success: boolean;
  meta: D1Meta;
}

export interface D1PreparedStatement {
  bind(...values: unknown[]): D1PreparedStatement;
  first<T = Record<string, unknown>>(): Promise<T | null>;
  all<T = Record<string, unknown>>(): Promise<D1Result<T>>;
  run<T = Record<string, unknown>>(): Promise<D1Result<T>>;
}

export interface D1Database {
  prepare(query: string): D1PreparedStatement;
  batch<T = Record<string, unknown>>(statements: D1PreparedStatement[]): Promise<D1Result<T>[]>;
}

export interface ExecutionContext {
  waitUntil(promise: Promise<unknown>): void;
  passThroughOnException?(): void;
}

export interface Env {
  DB: D1Database;
  ALLOWED_ORIGINS: string;
  SITE_URL: string;
  PUBLIC_BASE_URL: string;
  FROM_EMAIL: string;
  REPLY_TO: string;
  /** Most confirmation emails sent per UTC day (default 60), so signups cannot use up the Resend quota. */
  DAILY_CONFIRM_CAP?: string;
  // Secrets
  RESEND_API_KEY?: string;
  LIST_ADMIN_TOKEN?: string;
}

export type Status = 'pending' | 'active' | 'unsubscribed' | 'bounced';

export interface SubscriberRow {
  id: number;
  email: string;
  status: Status;
  source: string;
  tags_json: string;
  pending_tag: string | null;
  confirm_token_hash: string | null;
  confirm_expires_at: string | null;
  unsub_token: string;
  created_at: string;
  confirmed_at: string | null;
  welcomed_at: string | null;
  unsubscribed_at: string | null;
}

import type { APIRoute } from 'astro';
import { llmsTxt } from '../lib/markdown';
import { loadWriting } from '../lib/writing';
import { loadStore } from '../lib/store';

export const GET: APIRoute = async () =>
  new Response(llmsTxt(await loadWriting(), await loadStore()), { headers: { 'content-type': 'text/plain; charset=utf-8' } });

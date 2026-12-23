import type { APIRoute } from 'astro';
import { llmsTxt } from '../lib/markdown';
import { loadWriting } from '../lib/writing';
import { loadKits } from '../lib/kits';

export const GET: APIRoute = async () =>
  new Response(llmsTxt(await loadWriting(), await loadKits()), { headers: { 'content-type': 'text/plain; charset=utf-8' } });

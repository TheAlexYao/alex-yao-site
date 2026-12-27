import type { APIRoute } from 'astro';
import { vampMarkdown } from '../../lib/markdown';

export const GET: APIRoute = () =>
  new Response(vampMarkdown(), { headers: { 'content-type': 'text/markdown; charset=utf-8' } });

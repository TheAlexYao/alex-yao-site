import type { APIRoute } from 'astro';
import { workMarkdown } from '../../lib/markdown';

export const GET: APIRoute = () =>
  new Response(workMarkdown(), { headers: { 'content-type': 'text/markdown; charset=utf-8' } });

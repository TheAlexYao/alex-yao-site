import type { APIRoute } from 'astro';
import { toolsMarkdown } from '../../lib/markdown';

export const GET: APIRoute = () =>
  new Response(toolsMarkdown(), { headers: { 'content-type': 'text/markdown; charset=utf-8' } });

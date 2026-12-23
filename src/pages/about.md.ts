import type { APIRoute } from 'astro';
import { aboutMarkdown } from '../lib/markdown';

export const GET: APIRoute = () =>
  new Response(aboutMarkdown(), { headers: { 'content-type': 'text/markdown; charset=utf-8' } });

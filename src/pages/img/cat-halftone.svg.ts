import type { APIRoute } from 'astro';
import { halftoneSvg } from '../../lib/halftone';

// Static halftone of the masthead cat, built once from public/img/cat-serious.jpg.
export const GET: APIRoute = async () =>
  new Response(await halftoneSvg(), { headers: { 'content-type': 'image/svg+xml; charset=utf-8' } });

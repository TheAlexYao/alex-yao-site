import type { APIRoute, GetStaticPaths } from 'astro';
import { entryMarkdown } from '../../lib/markdown';
import { isExternal, loadWriting, type Entry } from '../../lib/writing';

export const getStaticPaths = (async () => {
  const entries = await loadWriting();
  return entries
    .filter((entry) => entry.data.section === 'guides' && !isExternal(entry))
    .map((entry) => ({ params: { slug: entry.id }, props: { entry } }));
}) satisfies GetStaticPaths;

export const GET: APIRoute = ({ props }) =>
  new Response(entryMarkdown((props as { entry: Entry }).entry), {
    headers: { 'content-type': 'text/markdown; charset=utf-8' },
  });

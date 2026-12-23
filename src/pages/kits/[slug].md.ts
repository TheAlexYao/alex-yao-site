import type { APIRoute, GetStaticPaths } from 'astro';
import { getEntry } from 'astro:content';
import { kitMarkdown } from '../../lib/markdown';
import { loadKits, type Kit } from '../../lib/kits';

export const getStaticPaths = (async () => {
  const kits = await loadKits();
  return kits.map((kit) => ({ params: { slug: kit.id }, props: { kit } }));
}) satisfies GetStaticPaths;

export const GET: APIRoute = async ({ props }) => {
  const { kit } = props as { kit: Kit };
  const related = kit.data.relatedPost ? await getEntry('writing', kit.data.relatedPost) : undefined;
  return new Response(kitMarkdown(kit, related), {
    headers: { 'content-type': 'text/markdown; charset=utf-8' },
  });
};

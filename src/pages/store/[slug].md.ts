import type { APIRoute, GetStaticPaths } from 'astro';
import { getEntry } from 'astro:content';
import { productMarkdown } from '../../lib/markdown';
import { loadStore, type Product } from '../../lib/store';

export const getStaticPaths = (async () => {
  const products = await loadStore();
  return products.map((product) => ({ params: { slug: product.id }, props: { product } }));
}) satisfies GetStaticPaths;

export const GET: APIRoute = async ({ props }) => {
  const { product } = props as { product: Product };
  const related = product.data.relatedPost ? await getEntry('writing', product.data.relatedPost) : undefined;
  return new Response(productMarkdown(product, related), {
    headers: { 'content-type': 'text/markdown; charset=utf-8' },
  });
};

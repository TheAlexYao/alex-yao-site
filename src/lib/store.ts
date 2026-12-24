import { getCollection, type CollectionEntry } from 'astro:content';
import { SITE } from './site';

export type Product = CollectionEntry<'store'>;

/** All store products, in catalog order (order, then title). */
export async function loadStore(): Promise<Product[]> {
  const products = await getCollection('store');
  return products.sort((a, b) => a.data.order - b.data.order || a.data.title.localeCompare(b.data.title));
}

export const productPath = (product: Product) => `/store/${product.id}/`;
export const productMdPath = (product: Product) => `/store/${product.id}.md`;
export const productUrl = (product: Product) => new URL(productPath(product), SITE).href;

/** "Waitlist" or "Live · $29" (no price: just "Live"). */
export const productStatusLabel = (product: Product) =>
  product.data.status === 'live' ? (product.data.price ? `Live · ${product.data.price}` : 'Live') : 'Waitlist';

/** Consent scope for one product's waitlist. The Worker accepts at most 64 characters. */
export const productTag = (product: Product) => `product:${product.id}`.slice(0, 64);

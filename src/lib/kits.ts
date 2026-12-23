import { getCollection, type CollectionEntry } from 'astro:content';
import { SITE } from './site';

export type Kit = CollectionEntry<'kits'>;

/** All kits, in catalog order (order, then title). */
export async function loadKits(): Promise<Kit[]> {
  const kits = await getCollection('kits');
  return kits.sort((a, b) => a.data.order - b.data.order || a.data.title.localeCompare(b.data.title));
}

export const kitPath = (kit: Kit) => `/kits/${kit.id}/`;
export const kitMdPath = (kit: Kit) => `/kits/${kit.id}.md`;
export const kitUrl = (kit: Kit) => new URL(kitPath(kit), SITE).href;

/** "Waitlist" or "Live · $29" (no price: just "Live"). */
export const kitStatusLabel = (kit: Kit) =>
  kit.data.status === 'live' ? (kit.data.price ? `Live · ${kit.data.price}` : 'Live') : 'Waitlist';

export const kitTag = (kit: Kit) => `kit:${kit.id}`.slice(0, 64);

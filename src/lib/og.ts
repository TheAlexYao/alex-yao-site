import { DEFAULT_OG } from './site';

// Discover pre-generated 1200x630 PNG share cards under public/og/<slug>.png at build time
// without importing node:fs (so astro check needs zero @types/node).
const ogAssets = import.meta.glob('/public/og/*.png');

export function ogForSlug(slug: string, explicit?: string): string {
  if (explicit) return explicit;
  const candidate = `/public/og/${slug}.png`;
  return candidate in ogAssets ? `/og/${slug}.png` : DEFAULT_OG;
}

import type { APIRoute } from 'astro';
import { SITE } from '../lib/site';
import { isExternal, isoDay, loadWriting, pathFor } from '../lib/writing';
import { productPath, loadStore } from '../lib/store';
import { TOOLS, toolPath } from '../lib/tools';

// Preferred human pages only. Markdown companions are listed in /llms.txt.
export const GET: APIRoute = async () => {
  const entries = (await loadWriting()).filter((entry) => !isExternal(entry));
  const products = await loadStore();
  const newest = entries[0] ? isoDay(entries[0].data.updated ?? entries[0].data.date) : undefined;
  const newestGuide = entries.find((entry) => entry.data.section === 'guides');
  const pages: { path: string; lastmod?: string }[] = [
    { path: '/', lastmod: newest },
    { path: '/about/' },
    { path: '/work/' },
    { path: '/guides/', lastmod: newestGuide ? isoDay(newestGuide.data.updated ?? newestGuide.data.date) : undefined },
    { path: '/tools/' },
    ...TOOLS.map((tool) => ({ path: toolPath(tool) })),
    { path: '/store/' },
    ...entries.map((entry) => ({ path: pathFor(entry), lastmod: isoDay(entry.data.updated ?? entry.data.date) })),
    ...products.map((product) => ({ path: productPath(product) })),
  ];
  const urls = pages
    .map(
      (page) =>
        `  <url>\n    <loc>${SITE}${page.path}</loc>${page.lastmod ? `\n    <lastmod>${page.lastmod}</lastmod>` : ''}\n  </url>`,
    )
    .join('\n');
  const xml = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls}\n</urlset>\n`;
  return new Response(xml, { headers: { 'content-type': 'application/xml; charset=utf-8' } });
};

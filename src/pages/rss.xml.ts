import type { APIRoute } from 'astro';
import { BIO_SHORT, SITE } from '../lib/site';
import { KIND_LABEL, loadWriting, tagLabel, urlFor } from '../lib/writing';

const esc = (text: string) =>
  text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

export const GET: APIRoute = async () => {
  const entries = await loadWriting();
  const items = entries.map((entry) => {
    const url = urlFor(entry);
    const categories = [KIND_LABEL[entry.data.kind], ...entry.data.tags.map(tagLabel)]
      .map((category) => `      <category>${esc(category)}</category>`)
      .join('\n');
    return [
      '    <item>',
      `      <title>${esc(entry.data.title)}</title>`,
      `      <link>${esc(url)}</link>`,
      `      <guid isPermaLink="true">${esc(url)}</guid>`,
      `      <pubDate>${entry.data.date.toUTCString()}</pubDate>`,
      `      <description>${esc(entry.data.description)}</description>`,
      categories,
      '    </item>',
    ].join('\n');
  });
  const latest = entries[0]?.data.updated ?? entries[0]?.data.date ?? new Date();
  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">
  <channel>
    <title>Alex Yao</title>
    <link>${SITE}/</link>
    <description>${esc(BIO_SHORT)}</description>
    <language>en-us</language>
    <lastBuildDate>${latest.toUTCString()}</lastBuildDate>
    <atom:link href="${SITE}/rss.xml" rel="self" type="application/rss+xml" />
${items.join('\n')}
  </channel>
</rss>
`;
  return new Response(xml, { headers: { 'content-type': 'application/rss+xml; charset=utf-8' } });
};

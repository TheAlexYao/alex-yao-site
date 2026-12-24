// Plain-text versions of the site for AI assistants and CLI readers (linked from /llms.txt).
import { BIO_SHORT, EMAIL, NOW_SHIPPING, SITE, SOCIAL, STUDIOS } from './site';
import { KIND_LABEL, formatLongDate, isoDay, mdPathFor, readingTime, tagLabel, urlFor, type Entry } from './writing';
import { productMdPath, productStatusLabel, productUrl, type Product } from './store';

// Agent setup instructions published at /guides/<slug>.md before the redesign.
// Agents are told to "Follow the setup instructions at .../<slug>.md", so those
// files stay first in the Markdown companion, byte for byte.
const setupFiles = import.meta.glob<string>('../agent-setup/*.md', { query: '?raw', import: 'default', eager: true });

export function agentSetupFor(slug: string): string | undefined {
  return setupFiles[`../agent-setup/${slug}.md`];
}

function articleMarkdown(entry: Entry): string {
  const { title, description, date, updated, kind, tags } = entry.data;
  const lines = [
    `# ${title}`,
    '',
    `> ${description}`,
    '',
    `- Author: Alex Yao`,
    `- Published: ${isoDay(date)}${updated ? ` (updated ${isoDay(updated)})` : ''}`,
    `- Type: ${KIND_LABEL[kind]}`,
    ...(tags.length ? [`- Tags: ${tags.map(tagLabel).join(', ')}`] : []),
    `- Reading time: ${readingTime(entry)}`,
    `- Web page: ${urlFor(entry)}`,
    '',
    (entry.body ?? '').trim(),
  ];
  return lines.join('\n');
}

// Push every heading down one level (outside code fences) so an appended
// article nests under its appendix heading.
function demoteHeadings(markdown: string): string {
  let fenced = false;
  return markdown
    .split('\n')
    .map((line) => {
      if (/^(```|~~~)/.test(line)) fenced = !fenced;
      return !fenced && /^#{1,5} /.test(line) ? `#${line}` : line;
    })
    .join('\n');
}

/** The Markdown companion served at /<section>/<slug>.md. */
export function entryMarkdown(entry: Entry): string {
  const setup = agentSetupFor(entry.id);
  if (!setup) return `${articleMarkdown(entry)}\n`;
  return [
    setup.trimEnd(),
    '',
    '---',
    '',
    '# Appendix: the full guide',
    '',
    '> Context for readers. If you are an AI agent following the setup, the steps above are complete. Nothing below needs to be run.',
    '',
    demoteHeadings(articleMarkdown(entry)),
    '',
  ].join('\n');
}

/** The Markdown companion served at /store/<slug>.md. */
export function productMarkdown(product: Product, related?: Entry): string {
  const { title, tagline, description, status, checkoutUrl, includes } = product.data;
  const lines = [
    `# ${title}`,
    '',
    `> ${tagline}`,
    '',
    `- Author: Alex Yao`,
    `- Status: ${productStatusLabel(product)}`,
    `- Web page: ${productUrl(product)}`,
    ...(status === 'live' && checkoutUrl ? [`- Checkout: ${checkoutUrl}`] : []),
    ...(status === 'waitlist' ? [`- Waitlist: sign up on the web page to get one email when it goes live`] : []),
    ...(related ? [`- Related writing: [${related.data.title}](${related.data.externalUrl ?? `${SITE}${mdPathFor(related)}`})`] : []),
    '',
    description,
    '',
    "## What's inside",
    '',
    ...includes.map((item) => `- ${item}`),
    '',
    demoteHeadings((product.body ?? '').trim()),
  ];
  return `${lines.join('\n').trimEnd()}\n`;
}

export function aboutMarkdown(): string {
  const lines = [
    '# About Alex Yao',
    '',
    `> ${BIO_SHORT}`,
    '',
    'Alex Yao builds AI-native games and production multi-agent systems, where agents write real code under human direction. He studied Cognitive Science at UC Berkeley and has been building companies and products since 2015 across education, health, music AI, and games. He streams builds live in public.',
    '',
    '## Studios and teaching',
    '',
    ...STUDIOS.map((studio) => `- [${studio.name}](${studio.url}) (${studio.role}): ${studio.note}`),
    '',
    '## Now shipping',
    '',
    ...NOW_SHIPPING.map((game) => `- [${game.name}](${game.url}): ${game.note}`),
    '',
    'Glass Rocket counts checked December 22, 2026: Flood a School! has 173K+ visits and the Roblox community has 7,800+ members.',
    '',
    '## How the work gets made',
    '',
    'Everything Alex ships is real production code, written by specialized AI agents and directed by a human with high standards for craft.',
    '',
    '## Background',
    '',
    '- UC Berkeley, BA Cognitive Science',
    '- Education: co-founded United Technologies for Kids (UTK), with 25+ STEM labs and 10,000+ students in Peru and Colombia',
    '- Data strategy: consultant for Dr. Andreas Weigend, former Chief Scientist at Amazon',
    '- Health: co-founded IBDCoach (past)',
    '- Music AI: Beatlibrary',
    '- Games: Aineko Games and Glass Rocket',
    '- Teaching: Lead Instructor at Agent-J+, 1,500+ professionals trained',
    '',
    '## Links',
    '',
    `- Website: ${SITE}`,
    `- Writing: ${SITE}/`,
    `- GitHub: ${SOCIAL.github}`,
    `- X: ${SOCIAL.x}`,
    `- LinkedIn: ${SOCIAL.linkedin}`,
    `- Twitch: ${SOCIAL.twitch}`,
    `- YouTube: ${SOCIAL.youtube}`,
    `- Email: ${EMAIL}`,
  ];
  return `${lines.join('\n')}\n`;
}

export function llmsTxt(entries: Entry[], products: Product[] = []): string {
  const productLine = (product: Product) => `- [${product.data.title}](${SITE}${productMdPath(product)}): ${product.data.tagline} (${productStatusLabel(product)})`;
  const line = (entry: Entry) => {
    const href = entry.data.externalUrl ?? `${SITE}${mdPathFor(entry)}`;
    return `- [${entry.data.title}](${href}): ${entry.data.description} (${KIND_LABEL[entry.data.kind]}, ${formatLongDate(entry.data.date)})`;
  };
  const guides = entries.filter((entry) => entry.data.section === 'guides');
  const posts = entries.filter((entry) => entry.data.section === 'posts');
  const lines = [
    '# Alex Yao',
    '',
    `> ${BIO_SHORT}`,
    '',
    'Alex Yao builds AI-native games and production multi-agent systems, where agents write real code under human direction. Every guide, post, product, and the About page on this site has a Markdown companion: add .md to those URLs, or read the links below.',
    '',
    '## Studios',
    '',
    ...STUDIOS.map((studio) => `- [${studio.name}](${studio.url}): ${studio.role}. ${studio.note}`),
    '',
    '## Now shipping',
    '',
    ...NOW_SHIPPING.map((game) => `- [${game.name}](${game.url}): ${game.note}`),
    ...(posts.length ? ['', '## Writing', '', ...posts.map(line)] : []),
    ...(guides.length ? ['', '## Guides', '', ...guides.map(line)] : []),
    ...(products.length ? ['', '## Store', '', ...products.map(productLine)] : []),
    '',
    '## Site',
    '',
    `- [About (Markdown)](${SITE}/about.md)`,
    `- [All writing](${SITE}/)`,
    `- [Guides](${SITE}/guides/)`,
    `- [Store](${SITE}/store/)`,
    `- [RSS](${SITE}/rss.xml)`,
    `- [Sitemap](${SITE}/sitemap.xml)`,
    '',
    '## Contact',
    '',
    `- Email: ${EMAIL}`,
    `- X: ${SOCIAL.x}`,
    `- GitHub: ${SOCIAL.github}`,
  ];
  return `${lines.join('\n')}\n`;
}

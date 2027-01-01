// Plain-text versions of the site for AI assistants and CLI readers (linked from /llms.txt).
import { BIO_SHORT, EMAIL, SITE, SOCIAL, STUDIOS } from './site';
import { KIND_LABEL, formatLongDate, isExternal, isoDay, mdPathFor, readingTime, tagLabel, urlFor, type Entry } from './writing';
import { productMdPath, productStatusLabel, productUrl, type Product } from './store';
import { TOOLS, TOOLS_DESCRIPTION, VAMP, toolMdPath, toolUrl, type Tool } from './tools';
import { WORK_DESCRIPTION, WORK_ITEMS, workUrl, type WorkItem } from './work';
import {
  VAMP_BENCHMARKS,
  VAMP_COMPARISON,
  VAMP_COMPARISON_NOTE,
  VAMP_DEMO,
  VAMP_DEMO_INTRO,
  VAMP_FIRST_PROMPT,
  VAMP_HEADLINE,
  VAMP_INSTALL,
  VAMP_INTRO,
  VAMP_MCP,
  VAMP_NUMBERS,
  VAMP_NUMBERS_NOTE,
  VAMP_PERMISSION_NOTE,
  VAMP_REQUIREMENTS,
} from './vamp';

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

const toolLine = (tool: Tool) => `- [${tool.name}](${SITE}${toolMdPath(tool)}): ${tool.summary}`;

/** The Markdown companion served at /tools/index.md. */
export function toolsMarkdown(): string {
  const lines = [
    '# Open-source tools by Alex Yao',
    '',
    `> ${TOOLS_DESCRIPTION}`,
    '',
    `- Web page: ${SITE}/tools/`,
    '',
    '## Tools',
    '',
    ...TOOLS.flatMap((tool) => [toolLine(tool), `  - Platform: ${tool.platform}`, `  - License: ${tool.license}`, `  - Source: ${tool.repo}`]),
  ];
  return `${lines.join('\n')}\n`;
}

/** The Markdown companion served at /tools/vamp.md. */
export function vampMarkdown(): string {
  const bash = (code: string) => ['```bash', code, '```'];
  const lines = [
    `# Vamp: ${VAMP_HEADLINE}`,
    '',
    `> ${VAMP.summary}`,
    '',
    '- Author: Alex Yao',
    `- Platform: ${VAMP.platform}, Apple Silicon`,
    `- License: ${VAMP.license}`,
    '- Price: free',
    `- Source: ${VAMP.repo}`,
    `- Web page: ${toolUrl(VAMP)}`,
    '',
    VAMP_INTRO,
    '',
    '## Demo: five notes and one revision',
    '',
    VAMP_DEMO_INTRO,
    '',
    ...VAMP_DEMO.map((item, i) => `${i + 1}. ${item.label} (${item.result}): ${item.ask.replace(/[.]$/, '')}. ${item.explain}`),
    '',
    '## Why not just paste a screenshot?',
    '',
    '| | Flat PNG | CleanShot X | Vamp |',
    '|---|---|---|---|',
    ...VAMP_COMPARISON.map((row) => `| ${row.feature} | ${row.flat} | ${row.cleanshot} | ${row.vamp} |`),
    '',
    VAMP_COMPARISON_NOTE,
    '',
    '## Install',
    '',
    VAMP_REQUIREMENTS,
    '',
    ...VAMP_INSTALL.flatMap((step, i) => [`### ${i + 1}. ${step.title}`, '', step.note, '', ...bash(step.code), '']),
    VAMP_PERMISSION_NOTE,
    '',
    '## Connect your agent',
    '',
    ...VAMP_MCP.flatMap((item) => [`${item.client}:`, '', ...bash(item.code), '']),
    'Then save a marked screenshot and ask:',
    '',
    `> ${VAMP_FIRST_PROMPT}`,
    '',
    '## Measured numbers',
    '',
    ...VAMP_NUMBERS.map((item) => `- ${item.value}: ${item.label}`),
    '',
    `${VAMP_NUMBERS_NOTE} [Read the full benchmark](${VAMP_BENCHMARKS}).`,
  ];
  return `${lines.join('\n')}\n`;
}

const workLine = (item: WorkItem, text: string) => `- [${item.title}](${workUrl(item)}): ${text}`;

/** The Markdown companion served at /work/index.md. */
export function workMarkdown(): string {
  const lines = [
    '# Work by Alex Yao',
    '',
    `> ${WORK_DESCRIPTION}`,
    '',
    `- Web page: ${SITE}/work/`,
    '',
    '## Selected work',
    '',
    ...WORK_ITEMS.flatMap((item) => [
      workLine(item, item.summary),
      `  - Type: ${item.category} (${item.meta})`,
      `  - ${item.cta}: ${workUrl(item)}`,
      ...(item.secondaryHref && item.secondaryLabel ? [`  - ${item.secondaryLabel}: ${item.secondaryHref}`] : []),
    ]),
    '',
    '## Studios',
    '',
    ...STUDIOS.filter((studio) => studio.role === 'Founder').map((studio) => `- [${studio.name}](${studio.url}): ${studio.note}`),
  ];
  return `${lines.join('\n')}\n`;
}

export function aboutMarkdown(): string {
  const lines = [
    '# About Alex Yao',
    '',
    `> ${BIO_SHORT}`,
    '',
    'Alex Yao builds games, MomoRoll on iOS, and Vamp for coding agents, with real production code written by AI agents under human direction. He studied Cognitive Science at UC Berkeley and has been building companies and products since 2015 across education, health, music AI, and games. He streams builds live in public.',
    '',
    '## Studios and teaching',
    '',
    ...STUDIOS.map((studio) => `- [${studio.name}](${studio.url}) (${studio.role}): ${studio.note}`),
    '',
    '## Selected work',
    '',
    ...WORK_ITEMS.map((item) => workLine(item, `${item.category}, ${item.meta}. ${item.tagline}`)),
    '',
    `Pictures and full details: [Work](${SITE}/work/).`,
    '',
    'Glass Rocket counts checked December 31, 2026: Flood a School! has 189K+ visits and the Roblox community has 8,400+ members.',
    '',
    '## How the work gets made',
    '',
    `Everything Alex ships is real production code, written by specialized AI agents and directed by a human with high standards for craft. He also builds [Vamp](${toolUrl(VAMP)}), an open-source Mac tool that shows coding agents what to change and checks their visual edits.`,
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

// Each llms.txt entry links the Markdown companion first, then the HTML page.
const webPage = (url: string) => `. [Web page](${url})`;

export function llmsTxt(entries: Entry[], products: Product[] = []): string {
  const productLine = (product: Product) => `- [${product.data.title}](${SITE}${productMdPath(product)}): ${product.data.tagline} (${productStatusLabel(product)})${webPage(productUrl(product))}`;
  const line = (entry: Entry) => {
    const href = entry.data.externalUrl ?? `${SITE}${mdPathFor(entry)}`;
    return `- [${entry.data.title}](${href}): ${entry.data.description} (${KIND_LABEL[entry.data.kind]}, ${formatLongDate(entry.data.date)})${isExternal(entry) ? '' : webPage(urlFor(entry))}`;
  };
  const guides = entries.filter((entry) => entry.data.section === 'guides');
  const posts = entries.filter((entry) => entry.data.section === 'posts');
  const lines = [
    '# Alex Yao',
    '',
    `> ${BIO_SHORT}`,
    '',
    'Alex Yao builds AI-native games and production multi-agent systems, where agents write real code under human direction. Every guide, post, tool, product, and the About page on this site has a Markdown companion: add .md to those URLs, or read the links below.',
    '',
    '## Studios',
    '',
    ...STUDIOS.map((studio) => `- [${studio.name}](${studio.url}): ${studio.role}. ${studio.note}`),
    '',
    '## Work',
    '',
    ...WORK_ITEMS.map((item) => workLine(item, `${item.category}, ${item.meta}. ${item.summary}`)),
    ...(posts.length ? ['', '## Writing', '', ...posts.map(line)] : []),
    ...(guides.length ? ['', '## Guides', '', ...guides.map(line)] : []),
    '',
    '## Tools',
    '',
    ...TOOLS.map((tool) => `${toolLine(tool)} [Web page](${toolUrl(tool)})`),
    ...(products.length ? ['', '## Store', '', ...products.map(productLine)] : []),
    '',
    '## Site',
    '',
    `- [About](${SITE}/about/)`,
    `- [About (Markdown)](${SITE}/about.md)`,
    `- [All writing](${SITE}/)`,
    `- [Work](${SITE}/work/)`,
    `- [Work (Markdown)](${SITE}/work/index.md)`,
    `- [Guides](${SITE}/guides/)`,
    `- [Tools](${SITE}/tools/)`,
    `- [Tools (Markdown)](${SITE}/tools/index.md)`,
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

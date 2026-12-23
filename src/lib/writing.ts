import { getCollection, type CollectionEntry } from 'astro:content';
import { SITE } from './site';

export type Entry = CollectionEntry<'writing'>;
export type Kind = Entry['data']['kind'];

export const KIND_LABEL: Record<Kind, string> = {
  essay: 'Essay',
  'field-note': 'Field Note',
  'study-note': 'Study Note',
  guide: 'Guide',
};

// Filter group for each kind, shown in the feed's filter bar.
export const KIND_GROUP: Record<Kind, { key: string; label: string }> = {
  essay: { key: 'essays', label: 'Essays' },
  'field-note': { key: 'field-notes', label: 'Field Notes' },
  'study-note': { key: 'study-notes', label: 'Study Notes' },
  guide: { key: 'guides', label: 'Guides' },
};

// Display names for tags. Anything not listed is title-cased from its slug.
const TAG_LABEL: Record<string, string> = {
  'ai-games': 'AI + Games',
  ai: 'AI',
  agents: 'Agents',
  openclaw: 'OpenClaw',
  roblox: 'Roblox',
  security: 'Security',
  spawn: 'Spawn',
  mcp: 'MCP',
};

export const tagKey = (tag: string) =>
  tag.trim().toLowerCase().replace(/[^a-z0-9+]+/g, '-').replace(/^-|-$/g, '');

export function tagLabel(tag: string): string {
  const key = tagKey(tag);
  return (
    TAG_LABEL[key] ??
    key
      .split('-')
      .filter(Boolean)
      .map((word) => word[0]!.toUpperCase() + word.slice(1))
      .join(' ')
  );
}

/** All published writing, newest first. */
export async function loadWriting(): Promise<Entry[]> {
  const entries = await getCollection('writing');
  return entries.sort((a, b) => b.data.date.getTime() - a.data.date.getTime() || a.id.localeCompare(b.id));
}

/** Keep hyphenated words ("Follow-Up") together when a title wraps. */
export const unbreakable = (title: string) => title.replace(/(\w)-(\w)/g, '$1\u2011$2');

export const isExternal = (entry: Entry) => Boolean(entry.data.externalUrl);

/** Site path of the reading page (undefined for external pieces). */
export const pathFor = (entry: Entry) => `/${entry.data.section}/${entry.id}/`;
export const mdPathFor = (entry: Entry) => `/${entry.data.section}/${entry.id}.md`;
export const hrefFor = (entry: Entry) => entry.data.externalUrl ?? pathFor(entry);
export const urlFor = (entry: Entry) => entry.data.externalUrl ?? new URL(pathFor(entry), SITE).href;

export function wordCount(markdown: string): number {
  const text = markdown
    .replace(/```[\s\S]*?```/g, (block) => block.replace(/[^\s]+/g, 'w')) // code counts, but loosely
    .replace(/<[^>]+>/g, ' ')
    .replace(/[#>*_`|\-[\]()!]/g, ' ');
  return text.split(/\s+/).filter(Boolean).length;
}

export function readingTime(entry: Entry): string {
  if (entry.data.readingTime) return entry.data.readingTime;
  const minutes = Math.max(1, Math.round(wordCount(entry.body ?? '') / 230));
  return `${minutes} min`;
}

const dateFmt = new Intl.DateTimeFormat('en-US', { month: 'short', day: '2-digit', year: 'numeric', timeZone: 'UTC' });
const longFmt = new Intl.DateTimeFormat('en-US', { month: 'long', day: 'numeric', year: 'numeric', timeZone: 'UTC' });
export const formatDate = (date: Date) => dateFmt.format(date);
export const formatLongDate = (date: Date) => longFmt.format(date);
export const isoDay = (date: Date) => date.toISOString().slice(0, 10);

/** Filter groups present across the given entries: tags first (by count), then kinds. */
export function filterGroups(entries: Entry[]) {
  const counts = new Map<string, { key: string; label: string; count: number }>();
  for (const entry of entries) {
    for (const tag of entry.data.tags) {
      const key = tagKey(tag);
      const row = counts.get(key) ?? { key, label: tagLabel(tag), count: 0 };
      row.count++;
      counts.set(key, row);
    }
  }
  const tags = [...counts.values()].sort((a, b) => b.count - a.count || a.label.localeCompare(b.label));
  const kinds = new Map<string, { key: string; label: string; count: number }>();
  for (const entry of entries) {
    const group = KIND_GROUP[entry.data.kind];
    if (counts.has(group.key)) continue; // a tag already uses this name
    const row = kinds.get(group.key) ?? { ...group, count: 0 };
    row.count++;
    kinds.set(group.key, row);
  }
  return [...tags, ...kinds.values()];
}

/** Filter keys an entry belongs to (its tags and its kind group). */
export const filterKeys = (entry: Entry) => [
  ...entry.data.tags.map(tagKey),
  KIND_GROUP[entry.data.kind].key,
];

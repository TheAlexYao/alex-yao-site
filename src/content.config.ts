import { defineCollection } from 'astro:content';
import { glob } from 'astro/loaders';
import { z } from 'astro/zod';

// A day written as 2026-03-07, with or without quotes. Plain z.coerce.date()
// would also turn an empty "date:" into 1 January 1970 without complaint.
const day = z.union([z.date(), z.iso.date(), z.iso.datetime()]).pipe(z.coerce.date());

export const KINDS = ['essay', 'field-note', 'study-note', 'guide'] as const;
export const DIAGRAMS = ['pipeline', 'security', 'workspace', 'benchmark', 'roblox', 'loop'] as const;

// Everything published lives in src/content/writing/<slug>.md. The file name is
// the address: section "guides" -> /guides/<slug>/, section "posts" ->
// /posts/<slug>/. Drafts live in /drafts at the repo root and never publish.
const writing = defineCollection({
  loader: glob({ base: './src/content/writing', pattern: '*.md' }),
  schema: z
    .object({
      title: z.string().min(1).max(120),
      description: z.string().min(1).max(240),
      date: day,
      updated: day.optional(),
      kind: z.enum(KINDS),
      section: z.enum(['posts', 'guides']),
      tags: z.array(z.string().min(1).max(32)).max(6).default([]),
      // Leave out to compute from the word count.
      readingTime: z.string().max(20).optional(),
      featured: z.boolean().default(false),
      diagram: z.enum(DIAGRAMS).optional(),
      // Path under /public or a full URL.
      ogImage: z.string().optional(),
      // Set when the piece lives elsewhere (syndicated or published on another site).
      externalUrl: z.url({ protocol: /^https$/ }).optional(),
    })
    .refine((entry) => entry.kind !== 'guide' || entry.section === 'guides', {
      error: 'A guide belongs in the guides section.',
      path: ['section'],
    }),
});

export const collections = { writing };

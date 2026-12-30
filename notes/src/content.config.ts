import { defineCollection } from 'astro:content';
import { glob } from 'astro/loaders';
import { z } from 'astro/zod';
import { archived, corpus, noteSlug } from './site/corpus.ts';

// NOTES_ONLY=ml/serving-systems builds only the notes under that path, for a
// quick look. Links are still checked against every note.
const only = process.env.NOTES_ONLY?.replace(/^\/|\/$/g, '');
const pattern = only
  ? corpus().notes.map((n) => n.file).filter((f) => /^index\.mdx?$/.test(f) || f.toLowerCase().startsWith(only.toLowerCase()))
  : ['**/*.{md,mdx}', '!templates/**', '!**/node_modules/**', ...archived().map((f) => `!${f}`)];

const text = z.union([z.string(), z.number(), z.boolean()]).transform(String);

const notes = defineCollection({
  loader: glob({
    pattern,
    base: './content',
    generateId: ({ entry }) => noteSlug(entry) || '/',
  }),
  schema: z.object({
    title: text,
    description: text,
    category: text.optional(),
    tags: z.array(text).default([]),
    date: z.coerce.date(),
    updated: z.coerce.date().optional(),
    aliases: z.array(text).default([]),
    authors: z.array(text).default([]),
    archive: z.boolean().default(false),
    hidden: z.boolean().default(false),
    // An older note may list a source as plain text.
    sources: z.array(z.union([z.string(), z.object({ title: text, url: z.string().optional(), type: z.string().optional() })])).default([]),
  }),
});

export const collections = { notes };

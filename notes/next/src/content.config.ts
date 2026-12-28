import { defineCollection } from 'astro:content';
import { glob } from 'astro/loaders';
import { z } from 'astro/zod';

const notes = defineCollection({
  loader: glob({ pattern: '**/*.mdx', base: './src/content' }),
  // The frontmatter the live site's notes already use.
  schema: z.object({
    title: z.string(),
    category: z.string(),
    tags: z.array(z.string()),
    date: z.coerce.date(),
    updated: z.coerce.date().optional(),
    authors: z.array(z.string()).optional(),
    status: z.string().optional(),
    description: z.string(),
    sources: z.array(z.object({ title: z.string(), url: z.string().optional(), type: z.string() })).default([]),
  }),
});

export const collections = { notes };

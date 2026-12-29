import { defineConfig } from 'astro/config';
import mdx from '@astrojs/mdx';
import { unified } from '@astrojs/markdown-remark';
import remarkMath from 'remark-math';
import rehypeKatex from 'rehype-katex';
import { remarkComponents, remarkNotes } from './src/site/markdown.ts';
import { hangingIndent } from './src/site/code.ts';
import site from './src/site/integration.ts';

export default defineConfig({
  site: 'https://notes.elimelt.com',
  output: 'static',
  // Notes have no trailing slash; folders do.
  trailingSlash: 'ignore',
  build: { format: 'file', assets: '_a' },
  publicDir: './static',
  outDir: './public',
  integrations: [mdx(), site()],
  prefetch: { defaultStrategy: 'hover', prefetchAll: true },
  markdown: {
    processor: unified({
      remarkPlugins: [remarkMath, remarkNotes, remarkComponents],
      rehypePlugins: [[rehypeKatex, { strict: false }]],
      smartypants: false,
    }),
    shikiConfig: {
      themes: { light: 'github-light', dark: 'github-dark' },
      defaultColor: false,
      langAlias: { plaintext: 'text', txt: 'text' },
      transformers: [hangingIndent],
    },
  },
  server: { port: 3002 },
});

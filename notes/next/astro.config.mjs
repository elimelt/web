import { defineConfig } from 'astro/config';
import mdx from '@astrojs/mdx';
import { unified } from '@astrojs/markdown-remark';
import remarkMath from 'remark-math';
import rehypeKatex from 'rehype-katex';

export default defineConfig({
  site: 'https://notes.elimelt.com',
  output: 'static',
  // The live site's URLs have no trailing slash on notes.
  trailingSlash: 'never',
  build: { format: 'file', inlineStylesheets: 'always' },
  publicDir: './static',
  // The parent directory's .gitignore covers "public"; the overlay script copies from here.
  outDir: './dist',
  integrations: [mdx()],
  markdown: {
    processor: unified({ remarkPlugins: [remarkMath], rehypePlugins: [rehypeKatex] }),
    shikiConfig: { themes: { light: 'github-light', dark: 'github-dark' }, defaultColor: false },
  },
  server: { port: 3002 },
});

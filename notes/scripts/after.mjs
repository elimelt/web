// What the site needs besides its pages: redirects from old addresses, each
// note's source for "Copy as Markdown", and the search index.
import { appendFileSync, copyFileSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import * as pagefind from "pagefind";
import { CONTENT, ORIGIN, corpus } from "../src/site/corpus.ts";
import { LIMIT, encode, redirects, retired } from "../src/site/redirects.ts";

const out = path.resolve(import.meta.dirname, "../public");

const rules = redirects();
if (rules.size > LIMIT) throw new Error(`${rules.size} redirects; Cloudflare Pages takes ${LIMIT}`);
writeFileSync(path.join(out, "_redirects"), `# Written by scripts/after.mjs from the notes' aliases and .notes/legacy-tags.txt\n${[...rules].map(([a, b]) => `${a} ${b} 301`).join("\n")}\n`);

const html = (s) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/"/g, "&quot;");
for (const [tag, to] of retired()) {
  const file = path.join(out, "tags", `${tag}.html`);
  mkdirSync(path.dirname(file), { recursive: true });
  writeFileSync(file, `<!doctype html><html lang="en"><meta charset="utf-8"><title>${html(tag)}</title><link rel="canonical" href="${html(ORIGIN + encode(to))}"><meta http-equiv="refresh" content="0; url=${html(encode(to))}"><p>This tag is now <a href="${html(encode(to))}">${html(to)}</a>.</p></html>\n`);
}

const { notes } = corpus();
const answered = new Set(readFileSync(path.resolve(import.meta.dirname, "../.notes/addresses.txt"), "utf8").split("\n"));
for (const n of notes) {
  const to = path.join(out, "static/markdown", `${n.slug === "" ? "index" : n.slug.replace(/\/$/, "/index")}.md`);
  mkdirSync(path.dirname(to), { recursive: true });
  copyFileSync(path.join(CONTENT, n.file), to);
  // A note that moved keeps its source at the old address too. A copy, since redirects are limited.
  for (const alias of n.front.aliases ?? []) {
    const was = `/static/markdown/${alias}.md`;
    if (!answered.has(was)) continue;
    mkdirSync(path.dirname(path.join(out, was)), { recursive: true });
    copyFileSync(path.join(CONTENT, n.file), path.join(out, was));
  }
}
const sources = notes.filter((n) => n.hidden).map((n) => `/static/markdown/${n.slug.replace(/\/$/, "/index")}.md\n  X-Robots-Tag: noindex\n`);
if (sources.length) appendFileSync(path.join(out, "_headers"), `\n# Sources of hidden notes, written by scripts/after.mjs\n${sources.join("")}`);

const { index } = await pagefind.createIndex({ excludeSelectors: ["pre.mermaid", ".katex-mathml", "script", "style"] });
const { page_count } = await index.addDirectory({ path: out, glob: "{*,algorithms/**/*,hardware/**/*,math/**/*,ml/**/*,papers/**/*,reference/**/*,software/**/*,solutions/**/*,systems/**/*,thoughts/**/*}.html" });
await index.writeFiles({ outputPath: path.join(out, "pagefind") });
await pagefind.close();
console.log(`${rules.size} redirects, ${retired().size} retired tags, ${notes.length} sources, ${page_count} pages in the search index`);

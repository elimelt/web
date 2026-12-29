// Every address the notes ever had, and where it leads now: aliases in the
// frontmatter, tag pages under older spellings, and pages of the pre-2026 site
// (docs/) whose names differ only in capitals. Cloudflare Pages takes 2,000.
import { existsSync, readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { ROOT, corpus, segment, tagSlug } from "./corpus.ts";
import { folders, tags } from "./site.ts";

export const LIMIT = 2000;
const SAFE = /[^A-Za-z0-9/\-_.~!$&'()*+,;=:@]/g;
export const encode = (p: string): string => p.replace(/[\s\S]/gu, (c) => (c.match(SAFE) ? encodeURIComponent(c) : c));

const lines = (file: string): string[] =>
  existsSync(file) ? readFileSync(file, "utf8").split("\n").map((l) => l.trim()).filter((l) => l && !l.startsWith("#")) : [];

function oldPages(dir: string, at = ""): string[] {
  if (!existsSync(dir)) return [];
  return readdirSync(path.join(dir, at), { withFileTypes: true }).flatMap((e) => {
    const rel = at ? `${at}/${e.name}` : e.name;
    if (e.isDirectory()) return oldPages(dir, rel);
    return e.name.endsWith(".html") ? [rel] : [];
  }).sort();
}

/** Pages of this site, without .html: "/a/b", "/a/". */
export function pages(): Set<string> {
  return new Set(["/", "/tags/", "/graph/", ...corpus().notes.map((n) => `/${n.slug}`), ...folders().map((f) => `/${f}`), ...[...tags().keys()].map((t) => `/tags/${t}`)]);
}

export function redirects(): Map<string, string> {
  const all = pages();
  const is = (p: string): boolean => all.has(p) || all.has(`${p}/`) || all.has(p.replace(/\/$/, ""));
  const out = new Map<string, string>();
  const add = (from: string, to: string) => {
    if (!out.has(encode(from))) out.set(encode(from), encode(to));
  };
  for (const n of corpus().notes) {
    for (const alias of n.front.aliases ?? []) {
      const a = String(alias).replace(/^\//, "").split("/").map(segment).join("/");
      const p = `/${a.replace(/(^|\/)index$/, "$1")}`;
      for (const from of p.endsWith("/") ? [p, p.slice(0, -1), `${p}index.html`] : [p, `${p}.html`]) if (from) add(from, `/${n.slug}`);
    }
  }
  // Addresses are lower case. Files with capitals were once served as they are.
  for (const n of corpus().notes) {
    const name = `/${n.file.replace(/\.mdx?$/, "")}`;
    if (name === name.toLowerCase()) continue;
    add(name, `/${n.slug}`);
    add(`${name}.html`, `/${n.slug}`);
  }
  const gone = retired();
  for (const tag of lines(path.join(ROOT, ".notes/legacy-tags.txt"))) {
    // A tag that is gone leaves a page that forwards, and Pages finds it with or without .html.
    if (is(`/tags/${tag}`) || gone.has(tag)) continue;
    const slug = tagSlug(tag);
    const to = all.has(`/tags/${slug}`) ? `/tags/${slug}` : gone.get(slug) ?? "/tags/";
    add(`/tags/${tag}.html`, to);
    if (tag !== slug) add(`/tags/${tag}`, to);
  }
  // Pages of the old site that differ from an alias or a page only in capitals.
  const lower = new Map([...out].map(([from, to]) => [decodeURIComponent(from).toLowerCase(), decodeURIComponent(to)]));
  for (const p of all) if (!lower.has(p.toLowerCase())) lower.set(p.toLowerCase(), p);
  for (const rel of oldPages(path.join(ROOT, "docs"))) {
    if (rel === "index.html" || /^(tags|categories)\//.test(rel)) continue;
    const old = `/${rel}`;
    const stem = old.replace(/\.html$/, "");
    if (is(stem) || out.has(encode(old))) continue;
    const to = lower.get(stem.toLowerCase()) ?? lower.get(old.toLowerCase());
    if (to === undefined) continue;
    add(old, to);
    add(stem, to);
  }
  for (const [from, to] of out) {
    const p = decodeURIComponent(from);
    if (from === to || is(p) || (p.endsWith(".html") && is(p.slice(0, -5)))) out.delete(from);
  }
  return out;
}

/** Tags that were merged or dropped, and the page each now leads to. There are too many for redirects. */
export function retired(): Map<string, string> {
  const all = pages();
  const out = new Map<string, string>();
  for (const line of lines(path.join(ROOT, ".notes/retired-tags.txt"))) {
    const [old, target] = line.split(" -> ").map((s) => s.trim());
    if (all.has(`/tags/${old}`)) continue;
    const p = `/${target.split("/").map(segment).join("/").replace(/(^|\/)index$/, "$1")}`;
    out.set(old, target === "tags" || !all.has(p) ? "/tags/" : p);
  }
  return out;
}

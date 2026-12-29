// Reads the built site back: every link and #heading leads somewhere, and no
// note's dates or address changed by accident.
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import path from "node:path";
import { corpus } from "../src/site/corpus.ts";

const out = path.resolve(import.meta.dirname, "../public");
const only = process.env.NOTES_ONLY;
const errors = [];
const pages = new Map();
const walk = (dir) => {
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, e.name);
    if (e.isDirectory()) {
      if (dir !== out || !["docs", "_a", "pagefind"].includes(e.name)) walk(full);
    } else if (e.name.endsWith(".html")) {
      const rel = path.relative(out, full).split(path.sep).join("/");
      if (content.has(rel)) continue;
      pages.set("/" + rel.replace(/(^|\/)index\.html$/, "$1").replace(/\.html$/, ""), readFileSync(full, "utf8"));
    }
  }
};
const { notes, files } = corpus();
const content = new Set(files.map((f) => f.toLowerCase()));
walk(out);

const ids = new Map();
const idsOf = (p) => {
  if (!ids.has(p)) ids.set(p, new Set([...pages.get(p).matchAll(/\sid="([^"]*)"/g)].map((m) => m[1].replace(/&amp;/g, "&"))));
  return ids.get(p);
};
for (const [page, html] of pages) {
  const seen = new Set();
  for (const [, href] of html.replace(/<script[\s\S]*?<\/script>/g, "").matchAll(/<a\s[^>]*?href="([^"]*)"/g)) {
    if (seen.has(href) || /^[a-z][a-z0-9+.-]*:|^\/\//i.test(href)) continue;
    seen.add(href);
    let [target, hash] = href.replace(/&amp;/g, "&").split("#");
    target = decodeURIComponent(target.split("?")[0]);
    if (!target) target = page;
    if (!target.startsWith("/")) {
      errors.push(`${page}: "${href}" should start with /`);
      continue;
    }
    const at = pages.has(target) ? target : pages.has(`${target}/`) ? `${target}/` : null;
    if (!at) {
      const file = path.join(out, target);
      if (existsSync(file) && statSync(file).isFile()) continue;
      if (existsSync(path.join(file, "index.html"))) continue;
      if (only) continue;
      errors.push(`${page}: "${href}" leads nowhere`);
    } else if (hash && !idsOf(at).has(decodeURIComponent(hash))) errors.push(`${page}: no heading "#${decodeURIComponent(hash)}" on ${at}`);
  }
}

// Dates and addresses of the site as it was before the move to Astro.
const before = JSON.parse(readFileSync(path.resolve(import.meta.dirname, "../.notes/before.json"), "utf8"));
const now = new Map(notes.map((n) => [n.slug, n.front]));
for (const [slug, was] of Object.entries(before)) {
  const is = now.get(slug);
  if (!is) errors.push(`/${slug}: this note's address is gone`);
  else {
    if (String(is.date) !== was.date) errors.push(`/${slug}: date was ${was.date}, now ${is.date}`);
    if ((is.updated ?? null) !== was.updated) errors.push(`/${slug}: updated was ${was.updated}, now ${is.updated}`);
    for (const a of was.aliases) if (!(is.aliases ?? []).map(String).includes(a)) errors.push(`/${slug}: the old address ${a} is gone from its aliases`);
  }
}

// Every address the site answered before the move: pages, old names, tags, files.
if (!only) {
  const rules = new Set(readFileSync(path.join(out, "_redirects"), "utf8").split("\n").filter((l) => l.startsWith("/")).map((l) => decodeURIComponent(l.split(" ")[0])));
  const isFile = (f) => existsSync(f) && statSync(f).isFile();
  for (const a of readFileSync(path.resolve(import.meta.dirname, "../.notes/addresses.txt"), "utf8").trim().split("\n")) {
    const f = path.join(out, a);
    if (!rules.has(a) && !isFile(f) && !isFile(`${f.replace(/\/$/, "")}.html`) && !isFile(path.join(f, "index.html"))) errors.push(`${a}: answered on the old site, not on this one`);
  }
  for (const line of readFileSync(path.join(out, "_redirects"), "utf8").split("\n").filter((l) => l.startsWith("/"))) {
    const [from, to] = line.split(" ").map(decodeURIComponent);
    const f = path.join(out, to);
    if (!isFile(f) && !isFile(`${f}.html`) && !isFile(path.join(f, "index.html"))) errors.push(`redirect ${from} leads to ${to}, which isn't there`);
    if (rules.has(to)) errors.push(`redirect ${from} leads to another redirect, ${to}`);
  }
}

if (errors.length) {
  console.error(errors.join("\n"));
  console.error(`\n${errors.length} problem(s) in ${pages.size} pages`);
  if (process.env.NOTES_LINKS !== "warn") process.exit(1);
} else console.log(`${pages.size} pages: links, headings, dates and addresses hold`);

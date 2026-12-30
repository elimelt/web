// The site as readers move through it: folders, tags and their notes.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { parse } from "yaml";
import { ROOT, corpus, newest, tagSlug, type Note } from "./corpus.ts";

export const NAME = "Elijah's Notes";

/** Folder names that don't read well as they stand. */
const NAMES: Record<string, string> = {
  ml: "Machine learning", nlp: "NLP", math: "Mathematics", ebpf: "eBPF", java: "Java", software: "Software engineering",
  "os-and-virtualization": "OS and virtualization", "java-spring-boot": "Java Spring Boot",
};
const words = (seg: string): string => NAMES[seg] ?? seg.replace(/^\d+-/, "").replace(/[-_]/g, " ").replace(/^./, (c) => c.toUpperCase()).replace(/\b(ml|gpu|cpu|llm|rtl|drf)\b/gi, (w) => w.toUpperCase());

const at = (slug: string): Note | undefined => corpus().notes.find((n) => n.slug === slug);
const path = (n: Note): string => n.slug.replace(/\/$/, "");
export const url = (n: Note): string => `/${n.slug}`;

/** Every folder that holds a note, "a/b/", whether or not it has an index. */
export function folders(): string[] {
  const all = new Set<string>();
  for (const n of corpus().notes) {
    const parts = path(n).split("/");
    for (let i = 1; i < parts.length; i++) all.add(`${parts.slice(0, i).join("/")}/`);
    if (n.slug.endsWith("/")) all.add(n.slug);
  }
  return [...all].sort();
}

export interface Entry { url: string; title: string; description?: string; date?: string; count?: number }

const entry = (n: Note): Entry => ({ url: url(n), title: n.front.title, description: n.front.description, date: newest(n) });

/** What lies directly in a folder: folders first, then notes. */
export function inside(folder: string): { folders: Entry[]; notes: Entry[] } {
  const direct = (p: string): boolean => p.startsWith(folder) && p !== folder && !p.slice(folder.length).replace(/\/$/, "").includes("/");
  return {
    folders: folders().filter(direct).map((f) => {
      const index = at(f);
      return { url: `/${f}`, title: folderName(f), description: index?.front.description, count: corpus().notes.filter((n) => n.slug.startsWith(f) && n.slug !== f).length };
    }),
    notes: corpus().notes.filter((n) => !n.slug.endsWith("/") && direct(n.slug)).map(entry),
  };
}

export const folderName = (f: string): string => at(f)?.front.title ?? words(f.replace(/\/$/, "").split("/").at(-1)!);

/** The folders above a page, from the top. */
export function trail(slug: string): { url: string; title: string }[] {
  const parts = slug.replace(/\/$/, "").split("/").slice(0, -1);
  return parts.map((p, i) => ({ url: `/${parts.slice(0, i + 1).join("/")}/`, title: words(p) }));
}

export function tags(): Map<string, Note[]> {
  const all = new Map<string, Note[]>();
  for (const n of corpus().notes) {
    for (const t of new Set((n.front.tags ?? []).map((t) => tagSlug(String(t))))) {
      if (!all.has(t)) all.set(t, []);
      all.get(t)!.push(n);
    }
  }
  return new Map([...all].sort(([a], [b]) => (a < b ? -1 : 1)));
}

/** One line on what a tag gathers, from .notes/taxonomy.yml. */
export function covers(tag: string): string | undefined {
  taxonomy ??= parse(readFileSync(join(ROOT, ".notes/taxonomy.yml"), "utf8")).tags as Record<string, { covers?: string }>;
  return Object.entries(taxonomy).find(([t]) => tagSlug(t) === tag)?.[1]?.covers;
}
let taxonomy: Record<string, { covers?: string }> | undefined;

export const entries = (notes: Note[]): Entry[] => notes.map(entry).sort((a, b) => (a.title < b.title ? -1 : 1));

/** Addresses each note links to, read from its source. */
export function linksOf(n: Note, resolve: (raw: string, from: string) => { url: string } | { error: string }): string[] {
  const out = new Set<string>();
  const add = (raw: string) => {
    if (!raw || /^[a-z][a-z0-9+.-]*:/i.test(raw)) return;
    const to = resolve(raw, n.file);
    if ("url" in to) out.add(to.url);
  };
  const body = n.body.replace(/```[\s\S]*?```/g, "").replace(/`[^`\n]*`/g, "");
  for (const m of body.matchAll(/\[\[([^\]|#]+)/g)) add(m[1].replace(/\\$/, ""));
  for (const m of body.matchAll(/\]\(([^)#?\s]+)/g)) add(m[1]);
  return [...out];
}

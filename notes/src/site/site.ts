// The site as readers move through it: folders, tags and their notes.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { parse } from "yaml";
import { ROOT, corpus, hiddenFolder, listed, newest, resolve, tagSlug, type Note } from "./corpus.ts";

export const NAME = "Elijah's Notes";

/** Folder names that don't read well as they stand. */
const NAMES: Record<string, string> = {
  ml: "Machine learning", nlp: "NLP", math: "Mathematics", ebpf: "eBPF", java: "Java", software: "Software engineering",
  "os-and-virtualization": "OS and virtualization", "java-spring-boot": "Java Spring Boot",
};
const words = (seg: string): string => NAMES[seg] ?? seg.replace(/^\d+-/, "").replace(/[-_]/g, " ").replace(/^./, (c) => c.toUpperCase()).replace(/\b(ml|gpu|cpu|llm|rtl|drf)\b/gi, (w) => w.toUpperCase());

/** A folder's name in the tree and on the map, where its page's title would be long. */
export const shortName = (f: string): string => words(f.replace(/\/$/, "").split("/").at(-1)!);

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

/** What lies directly in a folder: folders first, then notes. Only a hidden folder's own page lists what is hidden. */
export function inside(folder: string): { folders: Entry[]; notes: Entry[] } {
  const notes = folder && hiddenFolder(folder) ? corpus().notes : listed();
  const direct = (p: string): boolean => p.startsWith(folder) && p !== folder && !p.slice(folder.length).replace(/\/$/, "").includes("/");
  return {
    folders: folders().filter((f) => direct(f) && notes.some((n) => n.slug.startsWith(f))).map((f) => {
      const index = at(f);
      return { url: `/${f}`, title: folderName(f), description: index?.front.description, count: notes.filter((n) => n.slug.startsWith(f) && n.slug !== f).length };
    }),
    notes: notes.filter((n) => !n.slug.endsWith("/") && direct(n.slug)).map(entry),
  };
}

/** The notes written last, no more than two from one folder, so that a new series doesn't fill the list. */
export function latest(count: number): (Entry & { section: string })[] {
  const folder = (n: Note): string => n.slug.split("/").slice(0, -1).join("/");
  const seen = new Map<string, number>();
  return listed().filter((n) => n.slug && !n.slug.endsWith("/"))
    .sort((a, b) => (a.front.date > b.front.date ? -1 : a.front.date < b.front.date ? 1 : a.slug < b.slug ? -1 : 1))
    .filter((n) => (seen.set(folder(n), (seen.get(folder(n)) ?? 0) + 1), seen.get(folder(n))! <= 2))
    .slice(0, count)
    .map((n) => ({ ...entry(n), date: n.front.date, section: shortName(folder(n)) }));
}

export const folderName = (f: string): string => at(f)?.front.title ?? words(f.replace(/\/$/, "").split("/").at(-1)!);

// ---- The tree of all notes

export interface Branch { url: string; title: string; folder: boolean; children: Branch[] }

/**
 * Every folder and note, in the order in which each folder's own page brings
 * them up; what it doesn't mention comes after, by address. A folder that has
 * neither a page nor more than one thing in it gives way to that thing.
 */
export function tree(): Branch[] {
  return (grown ??= grow(""));
}
let grown: Branch[] | undefined;

function grow(folder: string): Branch[] {
  const index = at(folder);
  const order = index ? linksOf(index, resolve) : [];
  const rank = (url: string): number => {
    const direct = order.indexOf(url);
    // Home links to chosen notes first; only its links to the subjects count.
    if (direct >= 0 || folder === "") return direct < 0 ? Infinity : direct;
    const within = order.findIndex((u) => url.endsWith("/") && u.startsWith(url));
    return within < 0 ? Infinity : within;
  };
  const here = inside(folder);
  const list: Branch[] = [
    ...here.notes.map((n) => ({ url: n.url, title: n.title, folder: false, children: [] })),
    ...here.folders.map((f): Branch => {
      const children = grow(f.url.slice(1));
      const own = { url: f.url, title: shortName(f.url), folder: true, children };
      if (folder === "" || at(f.url.slice(1)) || children.length !== 1) return own;
      return children[0].folder ? { ...own, children: children[0].children } : children[0];
    }),
  ];
  // Folders the author numbered (0-foundation, 1-physical) keep their numbers' order.
  const number = (b: Branch): number => Number(/\/(\d+)-[^/]*\/$/.exec(b.url)?.[1] ?? NaN);
  const first = Math.min(...list.filter((b) => !Number.isNaN(number(b))).map((b) => rank(b.url)));
  const key = (b: Branch): [number, number, string] => (Number.isNaN(number(b)) ? [rank(b.url), 0, b.url] : [first, number(b), b.url]);
  list.sort((a, b) => {
    const [p, q] = [key(a), key(b)];
    const i = p.findIndex((v, k) => v !== q[k]);
    return i < 0 ? 0 : p[i] < q[i] ? -1 : 1;
  });
  return series(list);
}

/** "eBPF, Part 2: Maps" beside its other parts reads "2. Maps". */
function series(list: Branch[]): Branch[] {
  const part = (b: Branch) => /^(.+), Part (\d+): (.+)$/.exec(b.title);
  const first = list.map(part).find(Boolean);
  if (!first || list.filter((b) => part(b)?.[1] === first[1]).length < 3) return list;
  return list.map((b) => (part(b)?.[1] === first[1] ? { ...b, title: `${part(b)![2]}. ${part(b)![3]}` } : b));
}

interface Step { url: string; title: string; folder?: string }
/** The notes before and after one in its subject, in the tree's order; `folder` is set where the folder changes. `place` is its number among the notes of its own folder. */
export function beside(url: string): { before?: Step; after?: Step; place?: { n: number; of: number; url: string; title: string } } {
  const flat: { b: Branch; folder?: Branch }[] = [];
  const walk = (list: Branch[], folder?: Branch) => list.forEach((b) => (b.folder ? walk(b.children, b) : flat.push({ b, folder })));
  walk(tree().filter((b) => url.startsWith(b.url)));
  const i = flat.findIndex(({ b }) => b.url === url);
  if (i < 0) return {};
  const { folder } = flat[i];
  const to = (k: number): Step | undefined => flat[k] && { url: flat[k].b.url, title: flat[k].b.title, folder: flat[k].folder === folder ? undefined : flat[k].folder?.title };
  const own = folder?.children.filter((b) => !b.folder) ?? [];
  return { before: to(i - 1), after: to(i + 1), place: folder && own.length > 1 ? { n: own.findIndex((b) => b.url === url) + 1, of: own.length, url: folder.url, title: folder.title } : undefined };
}

/** The folders above a page, from the top. */
export function trail(slug: string): { url: string; title: string }[] {
  const parts = slug.replace(/\/$/, "").split("/").slice(0, -1);
  return parts.map((p, i) => ({ url: `/${parts.slice(0, i + 1).join("/")}/`, title: words(p) }));
}

export function tags(): Map<string, Note[]> {
  const all = new Map<string, Note[]>();
  for (const n of listed()) {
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

// ---- A colour for every part of the notes, the same in the tree and on the map

/** Each subject has a stretch of the colour circle, and its sections share it out. */
const ARC: Record<string, [from: number, to: number]> = { systems: [205, 300], ml: [18, 62], algorithms: [135, 172], math: [325, 350], hardware: [72, 100], software: [112, 122] };

export function hue(folder: string): { light: string; dark: string } {
  const [subject, section] = folder.replace(/^\//, "").split("/");
  const arc = ARC[subject];
  if (!arc) return { light: oklch(0.55, 0.012, 100), dark: oklch(0.72, 0.012, 100) };
  const sections = inside(`${subject}/`).folders.map((f) => f.url.split("/")[2]);
  const i = sections.indexOf(section);
  const h = arc[0] + (arc[1] - arc[0]) * (i < 0 || sections.length < 2 ? 0.5 : i / (sections.length - 1));
  return { light: oklch(0.55, 0.13, h), dark: oklch(0.74, 0.115, h) };
}

/** Written as sRGB, which every canvas understands. */
function oklch(l: number, c: number, h: number): string {
  const a = c * Math.cos((h * Math.PI) / 180), b = c * Math.sin((h * Math.PI) / 180);
  const [L, M, S] = [l + 0.3963377774 * a + 0.2158037573 * b, l - 0.1055613458 * a - 0.0638541728 * b, l - 0.0894841775 * a - 1.291485548 * b].map((v) => v ** 3);
  const rgb = [4.0767416621 * L - 3.3077115913 * M + 0.2309699292 * S, -1.2684380046 * L + 2.6097574011 * M - 0.3413193965 * S, -0.0041960863 * L - 0.7034186147 * M + 1.707614701 * S];
  return `#${rgb.map((v) => Math.min(1, Math.max(0, v))).map((v) => Math.round(255 * (v <= 0.0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - 0.055)).toString(16).padStart(2, "0")).join("")}`;
}

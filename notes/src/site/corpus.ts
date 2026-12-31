// What is in content/: every note with its address and dates, and every other
// file the site serves. The link checker, the pages and the feeds all read
// this one list.
import { existsSync, readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { parse } from "yaml";
import Slugger from "github-slugger";

/** notes/. The build runs a bundled copy of this file from elsewhere, so it can't ask where it lies. */
export const ROOT = existsSync(path.join(process.cwd(), "content")) ? process.cwd() : path.resolve(import.meta.dirname, "../..");
export const CONTENT = path.join(ROOT, "content");
export const ORIGIN = "https://notes.elimelt.com";
/** Folders in content/ that are never published. */
const SKIP = new Set(["templates", "private", ".obsidian", "node_modules", "__pycache__"]);

export interface Front {
  title: string;
  description: string;
  category?: string;
  tags?: string[];
  date: string;
  updated?: string;
  aliases?: string[];
  archive?: boolean;
  hidden?: boolean;
  [key: string]: unknown;
}

export interface Note {
  /** File path inside content/, with its extension. */
  file: string;
  /** Address without the leading slash: "a/b", or "a/" for a folder's index; "" is home. */
  slug: string;
  front: Front;
  body: string;
  /** Line of the file the body starts on, and how many signs come before it. */
  line: number;
  start: number;
  /** It has its page, and no list, map, search or feed names it. */
  hidden: boolean;
}

/** One path segment as it appears in an address. */
export const segment = (s: string): string =>
  s
    .replace(/\s/g, "-")
    .replace(/&/g, "-and-")
    .replace(/%/g, "-percent")
    .replace(/[?#<>:"|*]/g, "")
    .toLowerCase();

const slugPath = (p: string): string => p.split("/").map(segment).join("/");
export const tagSlug = (t: string): string => slugPath(t.trim()).replace(/\/$/, "");

/** "a/index" and "index" are folders: "a/" and "". */
export const noteSlug = (file: string): string => slugPath(file.replace(/\.mdx?$/, "")).replace(/(^|\/)index$/, "$1");

export function split(source: string): { front: Front; body: string; line: number; start: number } | null {
  const m = /^---\r?\n([\s\S]*?)\r?\n---[ \t]*(?:\r?\n|$)/.exec(source);
  if (!m) return null;
  // Dates stay the strings the author wrote; no time zone can move them.
  const front = parse(m[1], { schema: "failsafe" }) as Record<string, unknown>;
  const plain = parse(m[1]) as Record<string, unknown>;
  for (const key of ["date", "updated"]) if (front[key]) plain[key] = String(front[key]).slice(0, 10);
  return { front: plain as Front, body: source.slice(m[0].length), line: m[0].split("\n").length, start: m[0].length };
}

/** The file that hides a folder and all that is under it. */
const HIDE = ".hidden";
const veiled = (dir: string): boolean => existsSync(path.join(CONTENT, dir, HIDE)) || (dir !== "" && dir !== "." && veiled(path.dirname(dir)));
/** Whether a folder, "a/b/", is hidden as a whole. */
export const hiddenFolder = (f: string): boolean => corpus().notes.some((n) => n.slug.startsWith(f)) && corpus().notes.every((n) => n.hidden || !n.slug.startsWith(f));
/** The notes a reader can come across: all but the hidden ones. */
export const listed = (): Note[] => corpus().notes.filter((n) => !n.hidden);

let cache: { notes: Note[]; files: string[] } | undefined;
const kept: string[] = [];
/** Notes marked `archive: true` or `draft: true`: in the repository, never published. */
export const archived = (): string[] => (corpus(), kept);

export function corpus(fresh = false): { notes: Note[]; files: string[] } {
  if (cache && !fresh) return cache;
  kept.length = 0;
  const notes: Note[] = [];
  const files: string[] = [];
  const walk = (dir: string) => {
    for (const entry of readdirSync(path.join(CONTENT, dir), { withFileTypes: true })) {
      if (SKIP.has(entry.name) || entry.name.startsWith(".")) continue;
      const rel = dir ? `${dir}/${entry.name}` : entry.name;
      if (entry.isDirectory()) walk(rel);
      else if (/\.mdx?$/.test(entry.name)) {
        const parts = split(readFileSync(path.join(CONTENT, rel), "utf8"));
        if (!parts) throw new Error(`content/${rel} has no frontmatter`);
        if (parts.front.archive === true || parts.front.draft === true) kept.push(rel);
        else notes.push({ file: rel, slug: noteSlug(rel), ...parts, hidden: parts.front.hidden === true || veiled(dir) });
      } else files.push(rel);
    }
  };
  walk("");
  const seen = new Map<string, string>();
  for (const n of notes) {
    if (seen.has(n.slug)) throw new Error(`content/${n.file} and content/${seen.get(n.slug)} have the same address`);
    seen.set(n.slug, n.file);
  }
  notes.sort((a, b) => (a.slug < b.slug ? -1 : 1));
  return (cache = { notes, files: files.sort() });
}

/** The address of a served file. */
export const fileUrl = (rel: string): string => `/${slugPath(rel)}`;
export const newest = (n: Pick<Note, "front">): string => n.front.updated ?? n.front.date;

// ---- Links

const stripExt = (s: string): string => s.replace(/\.(mdx?|html)$/i, "");

/** Every ending of every note's path, so "raft" and "consensus-and-commit/raft" both find it. */
function endings(notes: Note[]): Map<string, Set<string>> {
  const map = new Map<string, Set<string>>();
  for (const n of notes) {
    const full = slugPath(stripExt(n.file));
    const names = [full, ...(full.endsWith("/index") ? [full.slice(0, -"/index".length)] : [])];
    for (const name of names) {
      const parts = name.split("/");
      for (let i = 0; i < parts.length; i++) {
        const key = parts.slice(i).join("/");
        if (!map.has(key)) map.set(key, new Set());
        map.get(key)!.add(n.slug);
      }
    }
  }
  return map;
}

let index: { ends: Map<string, Set<string>>; bySlug: Map<string, Note>; files: Map<string, string>; alias: Map<string, string> } | undefined;
function lookup() {
  if (index) return index;
  const { notes, files } = corpus();
  const alias = new Map<string, string>();
  for (const n of notes) for (const a of n.front.aliases ?? []) alias.set(slugPath(String(a).replace(/^\/|\/$/g, "")), n.slug);
  index = {
    ends: endings(notes),
    bySlug: new Map(notes.map((n) => [n.slug, n])),
    files: new Map(files.map((f) => [slugPath(f), f])),
    alias,
  };
  return index;
}

/** Folders and tag pages exist without a file of their own. */
const generated = (p: string): boolean => {
  if (p === "tags" || p === "graph" || p === "") return true;
  const { notes, files } = corpus();
  if (p.startsWith("tags/")) return notes.some((n) => n.front.tags?.some((t) => tagSlug(t) === p.slice(5) || tagSlug(t).startsWith(`${p.slice(5)}/`)));
  void files;
  return notes.some((n) => n.slug.startsWith(`${p}/`));
};

export type Target = { url: string; note?: Note } | { error: string };

/**
 * Where a link written in `from` (a file in content/) leads. Tries the path
 * from the top, then beside the note, then any note whose path ends that way.
 */
export function resolve(raw: string, from: string): Target {
  const { ends, bySlug, files, alias } = lookup();
  let target = raw.trim();
  try {
    target = decodeURIComponent(target);
  } catch {}
  const isFile = /\.[a-z0-9]{1,6}$/i.test(target) && !/\.(mdx?|html)$/i.test(target);
  const clean = slugPath(target.replace(/\\/g, "").replace(/^\//, "").replace(/\/$/, ""));
  const beside = path.posix.normalize(path.posix.join(path.posix.dirname(slugPath(from)), slugPath(target))).replace(/\/$/, "");
  const tries = target.startsWith("/") ? [clean] : target.startsWith(".") ? [beside] : [clean, beside];

  for (const t of tries) if (files.has(t)) return { url: `/${t}` };
  if (!isFile) {
    for (const t of tries) {
      const name = stripExt(t).replace(/(^|\/)index$/, "").replace(/\/$/, "");
      const note = bySlug.get(name) ?? bySlug.get(`${name}/`) ?? (name === "" ? bySlug.get("") : undefined);
      if (note) return { url: `/${note.slug}`, note };
    }
  }
  if (!target.startsWith(".")) {
    const found = ends.get(stripExt(clean));
    if (found?.size === 1) {
      const slug = [...found][0];
      return { url: `/${slug}`, note: bySlug.get(slug) };
    }
    if (found && found.size > 1) return { error: `"${raw}" could be ${[...found].map((s) => `/${s}`).join(" or ")}` };
    if (isFile) {
      const hits = [...files.keys()].filter((f) => f.endsWith(`/${clean}`));
      if (hits.length === 1) return { url: `/${hits[0]}` };
    }
  }
  for (const t of tries) {
    const to = alias.get(stripExt(t));
    if (to !== undefined) return { url: `/${to}`, note: bySlug.get(to) };
    if (generated(t)) return { url: `/${t}/`.replace(/^\/tags\/(.+)\/$/, "/tags/$1").replace(/^\/\/$/, "/") };
    if (t.startsWith("docs/")) return { url: `/${t}` };
  }
  return { error: `"${raw}" matches no note or file` };
}

/** A heading's id: the same rule the page uses. */
export const headingId = (text: string): string => new Slugger().slug(text);

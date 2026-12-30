// The recorded logs of the toy network, and three operations on them:
// filter by a value, correct one clock, and keep a line for the timeline.
import * as data from "./data.ts";

export const SOURCES = ["login", "web", "files", "proxy"] as const;
export type Source = (typeof SOURCES)[number];

export interface Line {
  id: number;
  source: Source;
  /** Seconds since midnight, as the source wrote it. */
  at: number;
  fields: [key: string, value: string][];
}

const KEYS = new Set(["req", "by", "from", "ses", "do", "desk", "status", "bytes", "client", "user", "ok", "read", "to", "up", "down", "secs"]);
/** Fields whose value can stand in another line too, and so can be followed. */
export const FOLLOW = new Set(["req", "by", "from", "ses", "desk", "client", "user", "to"]);

const seconds = (s: string): number => s.split(":").reduce((sum, x) => sum * 60 + Number(x), 0);
export const clock = (s: number): string => [s / 3600, (s / 60) % 60, s % 60].map((x) => String(Math.floor(x)).padStart(2, "0")).join(":");

export function parse(source: Source, text: string, id: number): Line {
  const [at, ...words] = text.split(" ");
  const fields: [string, string][] = [];
  for (const w of words) {
    const cut = w.indexOf("=");
    if (cut > 0 && KEYS.has(w.slice(0, cut))) fields.push([w.slice(0, cut), w.slice(cut + 1)]);
    else fields[fields.length - 1][1] += ` ${w}`; // "do=page /orders" has a space in it
  }
  return { id, source, at: seconds(at), fields };
}

let next = 0;
export const LINES: Line[] = SOURCES.flatMap((s) => data[s].trim().split("\n").map((l) => parse(s, l, next++)));
export const field = (l: Line, key: string): string | undefined => l.fields.find(([k]) => k === key)?.[1];
export const holds = (l: Line, value: string): boolean => l.fields.some(([k, v]) => FOLLOW.has(k) && v === value);

/** Pairs of lines about one request in the web log and in the file server's. */
export const shared: [web: Line, files: Line][] = LINES.filter((l) => l.source === "files" && field(l, "req")).map((l) => [
  LINES.find((w) => w.source === "web" && field(w, "req") === field(l, "req"))!,
  l,
]);
/** How far the file server's clock is behind: the middle of all the differences. */
export const BEHIND = shared.map(([w, f]) => w.at - f.at).sort((a, b) => a - b)[shared.length >> 1];

export interface State {
  /** The values followed so far; the last one says which lines are shown. None: all lines. */
  trail: string[];
  /** Whether the file server's lines are moved by BEHIND. */
  right: boolean;
  /** Lines kept for the timeline. */
  kept: number[];
  /** Groups that are shown line by line, by the id of their first line. */
  open: number[];
  /** Whether the list is shown beyond its first rows. */
  more: boolean;
}

export const time = (l: Line, right: boolean): number => l.at + (right && l.source === "files" ? BEHIND : 0);
const inOrder = (lines: Line[], right: boolean): Line[] => [...lines].sort((a, b) => time(a, right) - time(b, right) || a.id - b.id);

export const value = (s: State): string | undefined => s.trail[s.trail.length - 1];
export function shown(s: State): Line[] {
  const v = value(s);
  return inOrder(v === undefined ? LINES : LINES.filter((l) => holds(l, v)), s.right);
}

/** Two lines are alike if they differ only in time, request, file name and size. A size a hundred times larger is another kind. */
function kind(l: Line): string {
  return [l.source, ...l.fields.map(([k, v]) =>
    k === "up" ? `up${Math.floor(Math.log10(Number(v)) / 2)}`
    : k === "read" ? v.split("/")[1]
    : ["req", "bytes", "down", "secs"].includes(k) ? k
    : v)].join(" ");
}

export interface Group { lines: Line[] }
const PAUSE = 30 * 60;
/** Lines of one kind with pauses under half an hour, in the order of their first line. */
export function groups(lines: Line[], right: boolean): Group[] {
  const all: Group[] = [];
  const last = new Map<string, Group>();
  for (const l of lines) {
    const k = kind(l);
    const g = last.get(k);
    if (g && time(l, right) - time(g.lines[g.lines.length - 1], right) <= PAUSE) g.lines.push(l);
    else {
      const fresh = { lines: [l] };
      last.set(k, fresh);
      all.push(fresh);
    }
  }
  return all;
}

export const ROWS = 14;

/** The lines behind the timeline in the text, one for each step. */
export const STORY: number[] = (() => {
  const find = (source: Source, ok: (l: Line) => boolean) => LINES.find((l) => l.source === source && ok(l))!.id;
  const has = (l: Line, k: string, v: string) => field(l, k) === v;
  return [
    find("web", (l) => has(l, "from", "203.0.113.58")),
    find("web", (l) => has(l, "from", "203.0.113.58") && has(l, "status", "200")),
    find("login", (l) => has(l, "user", "tove") && has(l, "ok", "yes") && l.at > 19 * 3600),
    find("web", (l) => has(l, "desk", "10.20.0.17")),
    find("files", (l) => has(l, "client", "10.20.0.17")),
    find("proxy", (l) => has(l, "to", "tallow.example")),
    find("proxy", (l) => has(l, "to", "tallow.example") && Number(field(l, "up")) > 1e6),
  ];
})();

/** First shown: the connections to the unknown destination, and the whole timeline on one clock. */
export const start: State = { trail: ["tallow.example"], right: true, kept: STORY, open: [], more: false };

/** "10.20.0.17", "10.20.0.17 right", "all", "story right": a state named by a phrase in the text. */
export function named(text: string): State | null {
  const [what, clocks] = text.split(" ");
  const right = clocks === "right";
  if (clocks && !right) return null;
  if (what === "all") return { ...start, trail: [], right };
  if (what === "story") return { ...start, right };
  return LINES.some((l) => holds(l, what)) ? { ...start, trail: [what], right } : null;
}

/** Follows a value: a value that was followed before leads back to it. */
export function follow(s: State, v: string | null): State {
  const i = v === null ? -1 : s.trail.indexOf(v);
  const trail = v === null ? [] : i >= 0 ? s.trail.slice(0, i + 1) : [...s.trail, v];
  return { ...s, trail, open: [], more: false };
}

export const toggle = (list: number[], id: number): number[] => (list.includes(id) ? list.filter((x) => x !== id) : [...list, id]);
export const account = (s: State): Line[] => inOrder(s.kept.map((id) => LINES[id]), s.right);

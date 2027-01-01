// The power cut figure without its drawing: which recorded run a program is,
// which rows its tape has, and what each cut was found to leave.
import data from "./cuts.json" with { type: "json" };

export type How = "truncate" | "overwrite" | "rename";
export type Switch = "x" | "f" | "d" | "raw";
/** A way to save: the method, and which switches are on. */
export interface Program { how: How; x: boolean; f: boolean; d: boolean; raw: boolean }
/** What was found: a file as runs like "N4096 O1904", or "empty". */
export interface Found { config: string; tmp?: string }

interface Raw { t: number; c?: string; w?: string; at?: number; f?: number; o?: string }
export interface Row {
  kind: "call" | "off" | "write" | "flush" | "gap";
  text: string;
  /** Seconds since the program started. */
  t: number;
  /** The switch that puts this line in the program or takes it out. */
  toggle?: Switch;
  block?: number;
  /** One letter per combination of the writes since the last flush. */
  o?: string;
}

const RUNS = data.runs as unknown as Record<string, Raw[]>;
const STATES = data.states as unknown as Record<string, string>[];
/** Which switches mean something for a method. */
export const HAS: Record<How, Switch[]> = { truncate: ["x", "f", "raw"], overwrite: ["f"], rename: ["f", "d", "raw"] };

const CALLS: Record<How, [string, string, Switch?][]> = {
  truncate: [
    ["open", 'fd = open("config", O_TRUNC)'],
    ["other fsync", "another program calls fsync", "x"],
    ["write", "write(fd, text, 6000)"],
    ["fsync file", "fsync(fd)", "f"],
    ["close", "close(fd)"],
    ["saved", 'puts("saved")'],
  ],
  overwrite: [
    ["open", 'fd = open("config", O_WRONLY)'],
    ["write", "write(fd, text, 6000)"],
    ["fsync file", "fsync(fd)", "f"],
    ["close", "close(fd)"],
    ["saved", 'puts("saved")'],
  ],
  rename: [
    ["open", 'fd = open("config.tmp", O_CREAT)'],
    ["write", "write(fd, text, 6000)"],
    ["fsync file", "fsync(fd)", "f"],
    ["close", "close(fd)"],
    ["rename", 'rename("config.tmp", "config")'],
    ["fsync dir", "fsync(dir)", "d"],
    ["saved", 'puts("saved")'],
  ],
};

export function runName(p: Program): string {
  const on = (s: Switch) => p[s] && HAS[p.how].includes(s);
  const syncs = (["f", "d", "x"] as const).filter(on).join("");
  return p.how + (syncs ? `-${syncs}` : "") + (on("raw") ? "-raw" : "");
}

/** The tape of a program: its calls in order, the writes the disk received, and the waits between them. */
export function tape(p: Program): Row[] {
  const raw = RUNS[runName(p)];
  if (!raw) throw new Error(`no recording of ${runName(p)}`);
  const rows: Row[] = [];
  const calls = [...CALLS[p.how]];
  let texts = 0;
  let last = raw[0].t;
  for (const r of raw) {
    if (r.t - last > 1) rows.push({ kind: "gap", text: `${Math.round(r.t - last)} seconds pass`, t: r.t });
    last = r.t;
    if (r.c) {
      // close and rename were marked when they returned. Writes since the call before are ones that they caused, so
      // the call goes above them. An fsync was marked when it began, and the writes after it are its own.
      const from = rows.findLastIndex((x) => x.kind === "call") + 1;
      let to = /close|rename/.test(r.c) && !/fsync/.test(rows[from - 1].text) ? from : rows.length;
      while (calls[0][0] !== r.c) rows.splice(to++, 0, off(calls.shift()!, r.t));
      const [, text, toggle] = calls.shift()!;
      rows.splice(to, 0, { kind: "call", text, t: r.t, toggle });
    } else if (r.f) rows.push({ kind: "flush", text: "flush", t: r.t, o: r.o });
    else rows.push({ kind: "write", text: r.w === "text" ? (texts++ ? "new text, the rest" : "new text, first 4 KiB") : r.w!, t: r.t, block: r.at, o: r.o });
  }
  return rows;
  function off([, text, toggle]: [string, string, Switch?], t: number): Row {
    return { kind: "off", text, t, toggle };
  }
}

const found = (letter: string): Found => {
  const s = STATES[letter.charCodeAt(0) - 97];
  return { config: s.config, tmp: s["config.tmp"] };
};
const OLD: Found = { config: "O6000" };

export interface Cut {
  /** Rows of the writes that were sent and not yet flushed. */
  waiting: number[];
  /** What this combination leaves. */
  found: Found;
  /** How many combinations there are, and how many leave the same config. */
  ways: number;
  same: number;
  saved: boolean;
  /** Seconds since "saved" between which this cut falls; null while the program still runs. */
  from: number | null;
  to: number | null;
}

/** The power fails after the first `k` rows, and the waiting writes in `lost` never made it. */
export function cut(rows: Row[], k: number, lost: ReadonlySet<number>): Cut {
  let waiting: number[] = [];
  let o = "";
  for (let i = 0; i < k; i++) {
    const r = rows[i];
    if (r.kind === "write") waiting.push(i);
    if (r.kind === "flush") waiting = [];
    if (r.o) o = r.o;
  }
  const which = waiting.reduce((n, i, bit) => n + (lost.has(i) ? 0 : 1 << bit), 0);
  const it = o ? found(o[which]) : OLD;
  const all = o ? [...o].map((c) => found(c).config) : [OLD.config];
  const end = rows.findIndex((r) => r.text === 'puts("saved")');
  const saved = k > end;
  const t0 = rows[end].t;
  const next = rows.slice(k).find((r) => r.kind !== "gap" && r.kind !== "off");
  return {
    waiting,
    found: it,
    ways: all.length,
    same: all.filter((c) => c === it.config).length,
    saved,
    from: saved ? Math.max(0, rows[k - 1].kind === "gap" ? rows[k - 2].t - t0 : rows[k - 1].t - t0) : null,
    to: saved && next ? next.t - t0 : null,
  };
}

/** Where a <Try> puts the cut: after "saved", "gap2", "commit1", "flush1" or "text", at the "end", or just "before1", the first flush. */
export function place(rows: Row[], where: string): number {
  const m = /^([a-z]+)(\d*)$/.exec(where)!;
  if (m[1] === "end") return rows.length;
  if (m[1] === "text") return rows.findLastIndex((r) => r.text.startsWith("new text")) + 1;
  const is = (r: Row) =>
    m[1] === "saved" ? r.text === 'puts("saved")' : m[1] === "commit" ? r.text === "journal: commit block" : r.kind === m[1];
  if (m[1] === "before") return place(rows, `flush${m[2]}`) - 1;
  let n = Number(m[2] || 1);
  return rows.findIndex((r) => is(r) && --n === 0) + 1;
}

/** "rename-f-raw gap1 -2": a program, a place, and the waiting writes that are lost, counted from 1. */
export function parse(state: string): { program: Program; at: string; lost: number[] } {
  const [name, at = "saved", ...rest] = state.split(" ");
  const [how, ...on] = name.split("-");
  const s = on.filter((x) => x !== "raw").join("");
  return {
    program: { how: how as How, x: s.includes("x"), f: s.includes("f"), d: s.includes("d"), raw: on.includes("raw") },
    at,
    lost: rest.map((x) => -Number(x)),
  };
}

export const EVERY: Program[] = (Object.keys(HAS) as How[]).flatMap((how) =>
  Array.from({ length: 16 }, (_, i) => ({ how, x: !!(i & 1), f: !!(i & 2), d: !!(i & 4), raw: !!(i & 8) })).filter((p) =>
    (["x", "f", "d", "raw"] as const).every((s) => !p[s] || HAS[how].includes(s)),
  ),
);

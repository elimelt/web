// Serves a few prompts through a cache whose key is the reader's expression,
// with the model in shared/tiny-llama.ts, and compares every reused block with
// the K,V the prompt really needs. Lookup goes from the left and ends at the
// first miss. When the prompts on show don't expose a wrong key, it searches
// short prompts for some that do.

import { sameKV, type KV, type Next, type TinyLlama } from "../../lib/tiny-llama.ts";
import { compile, type Env, type Value } from "./expr.ts";

export interface Request {
  user: string;
  blocks: string[];
}

const [SCARED, BRAVE, HUG, FACE, RAN, ASK] = ["Sue was scared.", "Sue was brave.", "Mom gave her a hug.", "Mom saw her face.", "She ran home.", "She was very"];

export const REQUESTS: Request[] = [
  { user: "Ana", blocks: [SCARED, HUG, FACE, ASK] },
  { user: "Ben", blocks: [BRAVE, RAN, ASK] },
  { user: "Ben", blocks: [BRAVE, HUG, FACE, ASK] },
  { user: "Cy", blocks: [SCARED, HUG, FACE, ASK] },
];

export const NAMES = ["before", "block", "user"] as const;
export const PRESETS = ["block", "len(before), block", "before[-1:], block", "before, block", "before, block, user"];
export const RIGHT = "before, block";

export type State = "computed" | "reused" | "wrong";

export interface Row {
  user: string;
  blocks: { text: string; state: State; from?: number }[];
  /** The next word through the cache, and the one the prompt really gets. */
  got: string;
  want: string;
}

export interface Result {
  rows: Row[];
  /** Index of the first row the page added to break the key, or -1. */
  added: number;
  reused: number;
  total: number;
  /** Two uses of one name for different K,V. */
  clash: null | { block: string; row: number; from: number; here: string[]; there: string[] };
}

type KeyFn = (r: Request, i: number) => string;

export function keyFunction(source: string): KeyFn {
  const node = compile(source, NAMES);
  return (r, i) => {
    const env: Env = { before: r.blocks.slice(0, i), block: r.blocks[i], user: r.user };
    return JSON.stringify(node(env) as Value);
  };
}

interface Entry {
  kv: KV;
  row: number;
  before: string[];
}

export class Server {
  private readonly tokens = new Map<string, number[]>();
  private readonly truth = new Map<string, { kv: KV; ends: number[]; next: string }>();

  private readonly model: TinyLlama;

  constructor(model: TinyLlama) {
    this.model = model;
  }

  private ids(blocks: string[], i: number): number[] {
    const id = `${i === 0}|${blocks[i]}`;
    let t = this.tokens.get(id);
    if (!t) this.tokens.set(id, (t = [...(i ? [] : [1]), ...this.model.encode(blocks[i], false)]));
    return t;
  }

  /** The prompt run whole, with no cache. */
  private whole(blocks: string[]) {
    const id = blocks.join(" ");
    let t = this.truth.get(id);
    if (!t) {
      const parts = blocks.map((_, i) => this.ids(blocks, i));
      const run = this.model.run(parts.flat());
      let at = 0;
      t = { kv: run.kv, ends: parts.map((p) => (at += p.length)), next: this.model.nextWord(run).word };
      this.truth.set(id, t);
    }
    return t;
  }

  private serve(requests: Request[], key: KeyFn): Result {
    const store = new Map<string, Entry>();
    const result: Result = { rows: [], added: -1, reused: 0, total: 0, clash: null };
    requests.forEach((r, n) => {
      const want = this.whole(r.blocks);
      const row: Row = { user: r.user, blocks: [], got: "", want: want.next };
      let past = this.model.empty();
      let last: Next | null = null;
      let missed = false;
      r.blocks.forEach((text, i) => {
        const name = key(r, i);
        const found = store.get(name);
        // The last block always runs: its output is the next word.
        if (found && !missed && i < r.blocks.length - 1) {
          const from = i ? want.ends[i - 1] : 0;
          let same = found.kv.n === want.ends[i] - from;
          for (let t = 0; same && t < found.kv.n; t++) {
            for (let l = 0; same && l < this.model.layers; l++) same = sameKV(found.kv, t, want.kv, from + t, l, this.model.kvWidth);
          }
          row.blocks.push({ text, state: same ? "reused" : "wrong", from: found.row });
          if (!same) result.clash ??= { block: text, row: n, from: found.row, here: r.blocks.slice(0, i), there: found.before };
          past = this.model.concat([past, found.kv]);
          result.reused++;
        } else {
          missed = true;
          const at = past.n;
          last = this.model.run(this.ids(r.blocks, i), past);
          past = last.kv;
          row.blocks.push({ text, state: "computed" });
          if (!found) store.set(name, { kv: this.model.slice(past, at, past.n), row: n, before: r.blocks.slice(0, i) });
        }
      });
      row.got = this.model.nextWord(last!).word;
      result.rows.push(row);
      result.total += r.blocks.length;
    });
    return result;
  }

  answer(source: string): Result {
    const key = keyFunction(source);
    const base = this.serve(REQUESTS, key);
    if (base.clash) return base;
    const pair = breakKey(key);
    if (!pair) return base;
    // The second prompt reaches the shared name only if what comes before it is cached.
    const before = pair[1].blocks.slice(0, -2);
    const lead = before.length ? [{ user: pair[1].user, blocks: [...before, ASK] }] : [];
    const more = this.serve([...REQUESTS, pair[0], ...lead, pair[1]], key);
    if (!more.clash) return base;
    more.added = REQUESTS.length;
    return more;
  }
}

/** Blocks with their histories that breakKey tries: every ordering of up to five of its sentences. */
export const TRIED = 325;

/** Two prompts with one name for the same block after different openings, if any short prompts have one. */
export function breakKey(key: KeyFn): [Request, Request] | null {
  const words = [SCARED, BRAVE, HUG, FACE, RAN];
  const openings: string[][] = [[]];
  for (let a = 0; a < openings.length && openings[a].length < 4; a++) for (const w of words) if (!openings[a].includes(w)) openings.push([...openings[a], w]);
  const seen = new Map<string, Request>();
  for (const before of openings) {
    for (const block of words) {
      if (before.includes(block)) continue;
      const r: Request = { user: "Dee", blocks: [...before, block, ASK] };
      const name = key(r, before.length);
      const other = seen.get(name);
      // Any two entries here differ in before or in block.
      if (other) return [other, r];
      seen.set(name, r);
    }
  }
  return null;
}

// Token masks for a pattern, one per state of its automaton, computed the
// first time a text reaches the state and kept from then on.

import { atomOf, compile, walk, type Dfa } from "./regex.ts";

export type Vocab = (string | null)[];
export interface Mask { count: number; sample: string[] }

export const SAMPLE = 12;

/** The tokens the automaton can take from a state without dying. Byte fragments (null) are left out. */
export function allowed(dfa: Dfa, state: number, vocab: Vocab): number[] {
  const out: number[] = [];
  next: for (let id = 0; id < vocab.length; id++) {
    const token = vocab[id];
    if (!token) continue;
    let s = state;
    for (const ch of token) {
      s = dfa.trans[s][atomOf(dfa, ch.codePointAt(0)!)];
      if (s < 0) continue next;
    }
    out.push(id);
  }
  return out;
}

/** A few of them to show: some that move on to another state, then others from all over the vocabulary. */
function sample(dfa: Dfa, state: number, ids: number[], vocab: Vocab): string[] {
  const text = ids.map((id) => vocab[id]!);
  if (text.length <= SAMPLE) return text;
  const leaving = text.filter((t) => walk(dfa, state, t).state !== state).slice(0, 4);
  const staying = text.filter((t) => t.length > 3 && !leaving.includes(t));
  const pool = staying.length >= SAMPLE ? staying : text.filter((t) => !leaving.includes(t));
  const n = SAMPLE - leaving.length;
  return [...leaving, ...Array.from({ length: n }, (_, i) => pool[Math.floor(((i + 0.5) * pool.length) / n)])];
}

export class Pattern {
  readonly dfa: Dfa;
  readonly source: string;
  private readonly masks = new Map<number, Mask>();

  constructor(source: string) {
    this.source = source;
    this.dfa = compile(source);
  }

  /** The state before the text and after each character it can take. */
  states(text: string): number[] {
    return this.dfa.start < 0 ? [] : walk(this.dfa, this.dfa.start, text).path;
  }

  mask(state: number, vocab: Vocab): Mask {
    let m = this.masks.get(state);
    if (!m) {
      const ids = allowed(this.dfa, state, vocab);
      m = { count: ids.length, sample: sample(this.dfa, state, ids, vocab) };
      this.masks.set(state, m);
    }
    return m;
  }
}

export const PRESETS = [
  { name: "JSON", pattern: '\\{"name": "[A-Za-z ]*", "age": [0-9]+\\}', text: '{"name": "Ada", "age": 36}' },
  { name: "number", pattern: "-?(0|[1-9][0-9]*)(\\.[0-9]+)?", text: "-273.15" },
  { name: "date", pattern: "[0-9]{4}-[0-9]{2}-[0-9]{2}", text: "2026-12-15" },
  { name: "choice", pattern: "yes|no|maybe", text: "may" },
];

/** Everything the figure shows for one pattern and text. */
export interface Shown {
  pattern: string;
  text: string;
  states: number[];
  /** States of the whole automaton, and which of them may end the text. */
  size: number;
  ends: number[];
  masks: Record<number, Mask>;
}

export function show(p: Pattern, text: string, vocab: Vocab | null): Shown {
  const states = p.states(text);
  const masks: Record<number, Mask> = {};
  if (vocab) for (const s of new Set(states)) masks[s] = p.mask(s, vocab);
  return { pattern: p.source, text, states, size: p.dfa.trans.length, ends: p.dfa.accepting.flatMap((a, i) => (a ? [i] : [])), masks };
}

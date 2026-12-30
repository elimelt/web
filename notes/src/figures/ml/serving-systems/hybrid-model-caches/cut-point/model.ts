// Three prompts against one cache. The lookup is lookup.py of the note, line for
// line, and is tested on the answers that file gave.

export const BLOCK = 256; // tokens
export const STORED = 24; // blocks of the first prompt
export const OWN = 4; // blocks that the second and the third add after the shared part
export const WINDOW = 4; // blocks a layer with a 1,024-token window needs
export const START = 22;

export interface Cache {
  kv: Set<string>;
  tails: Set<string>;
  states: Set<string>;
}

export function fromLeft(stored: Set<string>, names: string[]): number {
  const gap = names.findIndex((name) => !stored.has(name));
  return gap < 0 ? names.length : gap;
}

export function fromRight(stored: Set<string>, names: string[], need: number): number {
  let row = 0;
  for (let i = names.length - 1; i >= 0; i--) {
    row = stored.has(names[i]) ? row + 1 : 0;
    if (row === need) return i + row;
  }
  return row;
}

export function resume(cache: Cache, names: string[], window: number): number {
  let n = fromLeft(cache.kv, names);
  for (;;) {
    let m = fromRight(cache.tails, names.slice(0, n), window);
    m = fromRight(cache.states, names.slice(0, m), 1);
    if (m === n) return n;
    n = m;
  }
}

/** What the window and the recurrent layers keep when a prompt has been read up to block n. */
function save(cache: Cache, names: string[], n: number): void {
  for (const name of names.slice(Math.max(0, n - WINDOW), n)) cache.tails.add(name);
  if (n) cache.states.add(names[n - 1]);
}

export interface Visit {
  /** Blocks in the prompt, blocks reused. */
  length: number;
  reused: number;
  /** Where each kind of layer could start if it were alone. */
  attention: number;
  window: number;
  recurrent: number;
}

function visit(cache: Cache, names: string[]): Visit {
  const shared = fromLeft(cache.kv, names);
  const reused = resume(cache, names, WINDOW);
  const known = names.slice(0, shared);
  const result = {
    length: names.length,
    reused,
    attention: shared,
    window: fromRight(cache.tails, known, WINDOW),
    recurrent: fromRight(cache.states, known, 1),
  };
  if (shared > reused) save(cache, names, shared); // it passes the place where it leaves the stored text
  for (const name of names) cache.kv.add(name);
  save(cache, names, names.length);
  return result;
}

const stem = Array.from({ length: STORED }, (_, i) => `stored ${i}`);
const branch = (at: number, who: string): string[] => [...stem.slice(0, at), ...Array.from({ length: OWN }, (_, i) => `${who} ${i}`)];

export interface Scene {
  at: number;
  second: Visit;
  third: Visit;
  /** Did the second prompt save something at the branch? */
  savedAtCut: boolean;
}

export function scene(at: number): Scene {
  const cache: Cache = { kv: new Set(), tails: new Set(), states: new Set() };
  visit(cache, stem);
  const before = at > 0 && cache.states.has(stem[at - 1]);
  const second = visit(cache, branch(at, "second"));
  const savedAtCut = at > 0 && !before && cache.states.has(stem[at - 1]);
  return { at, second, third: visit(cache, branch(at, "third")), savedAtCut };
}

// Which element of a hash map holds what, as update after update replaces
// keys. Follows alloc_htab_elem() and htab_map_update_elem() in
// kernel/bpf/hashtab.c: the new value goes into this CPU's spare element, and
// the element it replaces becomes the next spare. One CPU, keys that exist.
// The test compares every read of the kept pointer with a recording.

export interface Element {
  key: number;
  value: number;
  /** In the map, or the spare that the next update will write. */
  live: boolean;
}

export interface Row {
  /** The key updated in this step, 0 for the lookup that starts the program. */
  key: number;
  value: number;
  elements: Element[];
  /** What the pointer reads now, and whose value that is. */
  reads: number;
  verdict: "right" | "old" | "other";
}

export const KEYS = [1, 2, 3];
export const LONGEST = 8;
export const valueAt = (key: number, step: number): number => key * 100 + step;

/** Runs the updates after p = lookup(1). Element 0 holds key 1 then. */
export function run(script: number[]): Row[] {
  const elements: Element[] = [...KEYS.map((key) => ({ key, value: valueAt(key, 0), live: true })), { key: 0, value: 0, live: false }];
  const p = 0;
  let spare = 3;
  const row = (key: number, value: number): Row => {
    const now = elements.find((e) => e.live && e.key === 1)!;
    const at = elements[p];
    return { key, value, elements: elements.map((e) => ({ ...e })), reads: at.value, verdict: at.key !== 1 ? "other" : at === now ? "right" : "old" };
  };
  const rows = [row(0, 0)];
  script.slice(0, LONGEST).forEach((key, i) => {
    const old = elements.findIndex((e) => e.live && e.key === key);
    const value = valueAt(key, i + 1);
    elements[spare] = { key, value, live: true };
    elements[old].live = false;
    spare = old;
    rows.push(row(key, value));
  });
  return rows;
}

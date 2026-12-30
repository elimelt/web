// An input of 128,000 tokens as 1,000 blocks of 128, and what one step of
// attention reads of it with the paper's settings for Mistral 7B.

export const BLOCK = 128;
export const BLOCKS = 1000;
export const FIRST = 1;
export const RECENT = 4096 / BLOCK;
export const LOADED = 96;

export type Kind = "always" | "looked" | "stored";

/** Which blocks a real lookup picks depends on the text. These are made up: a few loose clusters. */
export function lookedUp(): Set<number> {
  const out = new Set<number>();
  let seed = 7;
  const next = (n: number): number => {
    seed = (seed * 48271) % 2147483647;
    return seed % n;
  };
  const old = BLOCKS - FIRST - RECENT;
  while (out.size < LOADED) {
    const start = FIRST + next(old);
    const length = 1 + next(4);
    for (let i = start; i < start + length && i < FIRST + old && out.size < LOADED; i++) out.add(i);
  }
  return out;
}

export function kinds(): Kind[] {
  const looked = lookedUp();
  return Array.from({ length: BLOCKS }, (_, i) => (i < FIRST || i >= BLOCKS - RECENT ? "always" : looked.has(i) ? "looked" : "stored"));
}

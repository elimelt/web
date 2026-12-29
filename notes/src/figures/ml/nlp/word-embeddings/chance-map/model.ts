// Rows of a co-occurrence table: which words stood near a word, how often, and
// how often chance would have put them there. No DOM, so tests and the build
// run it. rows.bin is written, and its layout described, by export_rows.py.

export const MAGIC = 0x53574f52;

export interface Entry {
  word: string;
  /** Times the pair met. */
  met: number;
  /** Times it would have met if words fell anywhere. */
  chance: number;
}

export interface Row {
  word: string;
  entries: Entry[];
}

export type By = "count" | "pmi";

export function decode(bytes: Uint8Array): Row[] {
  const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const u32 = (at: number) => v.getUint32(at, true);
  if (u32(0) !== MAGIC) throw new Error("not a table of rows");
  const [n, rows, len] = [u32(4), u32(8), u32(12)];
  const words = new TextDecoder().decode(bytes.subarray(16, 16 + len)).split("\n");
  if (words.length !== n) throw new Error(`expected ${n} words, found ${words.length}`);
  let at = 16 + len + ((4 - (len % 4)) % 4);
  const sums = Array.from({ length: n }, (_, i) => u32(at + 4 * i));
  at += 4 * n;
  const total = u32(at);
  at += 4;
  return Array.from({ length: rows }, () => {
    const [me, mine, size] = [u32(at), u32(at + 4), u32(at + 8)];
    const [places, counts] = [at + 16, at + 16 + 2 * size];
    at = counts + 2 * size;
    const entries = Array.from({ length: size }, (_, i) => {
      const w = v.getUint16(places + 2 * i, true);
      return { word: words[w], met: v.getUint16(counts + 2 * i, true), chance: (mine * sums[w]) / total };
    });
    return { word: words[me], entries };
  });
}

/** How many times more often than chance. Its logarithm is the PMI. */
export const ratio = (e: Entry): number => e.met / e.chance;

/** The k strongest entries that met at least `least` times. Ties keep the commoner word first. */
export function strongest(entries: Entry[], by: By, least: number, k = 10): Entry[] {
  // Rounded, so that equal ratios stay equal after floating-point division.
  const score = by === "count" ? (e: Entry) => e.met : (e: Entry) => Math.round(Math.log2(ratio(e)) * 1e9);
  return entries
    .filter((e) => e.met >= least)
    .sort((a, b) => score(b) - score(a) || b.met - a.met)
    .slice(0, k);
}

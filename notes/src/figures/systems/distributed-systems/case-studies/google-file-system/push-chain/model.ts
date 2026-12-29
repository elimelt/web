// When three replicas have received a megabyte that is passed along a chain
// in pieces, over links of 100 Mbit/s without delay. A calculation: push.py in
// gfs-experiments holds each piece back by the same rule, so its recorded times
// check the arithmetic and not a network.

export const BYTES = 1_000_000;
/** Bytes a 100 Mbit/s link sends in a millisecond. */
export const RATE = 12_500;

export interface Way {
  key: string;
  label: string;
  topology: "chain" | "star";
  piece: number;
}

export const WAYS: Way[] = [
  { key: "4", label: "in 4 KiB pieces", topology: "chain", piece: 4096 },
  { key: "64", label: "in 64 KiB pieces", topology: "chain", piece: 65_536 },
  { key: "256", label: "in 256 KiB pieces", topology: "chain", piece: 262_144 },
  { key: "whole", label: "after receiving all of it", topology: "chain", piece: BYTES },
  { key: "star", label: "no chain: the client sends all three", topology: "star", piece: 65_536 },
];
export const START = "256";

/** For each replica, when each piece starts and has finished arriving, in ms. */
export function arrivals({ topology, piece }: Pick<Way, "topology" | "piece">, replicas = 3): [number, number][][] {
  const sizes: number[] = [];
  for (let left = BYTES; left > 0; left -= piece) sizes.push(Math.min(piece, left));
  if (topology === "star") {
    let t = 0;
    const out: [number, number][][] = Array.from({ length: replicas }, () => []);
    for (const n of sizes) for (const r of out) r.push([t, (t += n / RATE)]);
    return out;
  }
  let ready = sizes.map(() => 0);
  return Array.from({ length: replicas }, () => {
    let free = 0;
    const got = sizes.map((n, k): [number, number] => {
      const start = Math.max(free, ready[k]);
      return [start, (free = start + n / RATE)];
    });
    ready = got.map(([, end]) => end);
    return got;
  });
}

export const finish = (way: Pick<Way, "topology" | "piece">): number => Math.max(...arrivals(way).map((r) => r.at(-1)![1]));

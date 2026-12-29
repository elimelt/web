// Reads the calls that the lab kernel recorded (slab-experiments/calls-*.txt.gz). Tests only.

import { readFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";

const DIR = new URL("../../../../../../../content/systems/operating-systems/memory/slab-experiments/", import.meta.url);

export interface Row {
  kind: "a" | "f" | "b" | "g";
  cost: number;
  interrupted: boolean;
  slab: number;
  state: number[]; // slabs, partial, main, spare, full, empty
}
export interface Run {
  name: string;
  shape: Record<string, number>;
  rows: Row[];
  /** active objects and slabs in slabinfo, after the frees and after a shrink */
  after: number[][];
}

export function runs(version: "74" | "618"): Run[] {
  return gunzipSync(readFileSync(new URL(`calls-${version}.txt.gz`, DIR)))
    .toString()
    .split("@@ ")
    .slice(1)
    .map((part) => {
      const lines = part.trim().split("\n");
      const shape = Object.fromEntries([...(lines[1] ?? "").matchAll(/(\w+)=(\d+)/g)].map((m) => [m[1], Number(m[2])]));
      const rows = lines
        .filter((l) => /^[afbg] /.test(l))
        .map((l) => {
          const [kind, ...n] = l.split(" ");
          const [cost, irq, slab, ...state] = n.map(Number);
          return { kind: kind as Row["kind"], cost, interrupted: irq === 1, slab, state };
        });
      const after = lines.filter((l) => l.includes("active_objs")).map((l) => [...l.matchAll(/=(\d+)/g)].map((m) => Number(m[1])));
      return { name: lines[0], shape, rows, after };
    });
}

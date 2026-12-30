// Writes states.json from the recorded stream: node make-states.ts
import { readFileSync, writeFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { FEWEST, MOST, SHARE, spaceSaving, type States } from "./model.ts";

const STREAM = new URL("../../../../../../content/algorithms/probabilistic/heavy-hitter-experiments/stream.u16.gz", import.meta.url);

export function stream(): { pages: Uint16Array; views: Uint16Array } {
  const raw = gunzipSync(readFileSync(STREAM));
  const all = new Uint16Array(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.length));
  return { pages: all.subarray(0, all.length / 2), views: all.subarray(all.length / 2) };
}

export function makeStates(): States {
  const { pages, views } = stream();
  const truth = new Map<number, number>();
  let total = 0;
  pages.forEach((p, t) => {
    truth.set(p, (truth.get(p) ?? 0) + views[t]);
    total += views[t];
  });
  const isHeavy = (p: number) => truth.get(p)! >= SHARE * total;
  const sizes: States["sizes"] = {};
  for (let m = FEWEST; m <= MOST; m++) sizes[m] = spaceSaving(pages, views, m).map((c) => [c.count, c.count - c.inherited, isHeavy(c.page) ? 1 : 0]);
  return { views: total, heavy: [...truth.keys()].filter(isHeavy).length, sizes };
}

if (import.meta.main) writeFileSync(new URL("states.json", import.meta.url), JSON.stringify(makeStates()));

// Own time of the two busiest functions in each of the fifteen recordings,
// counted from the packed profiles, and the spread the binomial formula predicts.

import data from "../../../../../../content/systems/performance/profiling-tracing-flame-graphs-experiments/profiles.json" with { type: "json" };

export const ENDS = "LinkInlineProcessor._findBracketEnds";
export const APPLY = "InlineProcessor.__applyPattern";

export interface Recording {
  samples: number;
  ends: number;
  apply: number;
}

const nameOf = (node: number): string => data.frames[data.nodes[node][1]]?.[0] ?? "";

function read(flat: number[]): Recording {
  const r = { samples: 0, ends: 0, apply: 0 };
  for (let i = 0; i < flat.length; i += 2) {
    const [name, n] = [nameOf(flat[i]), flat[i + 1]];
    r.samples += n;
    if (name === ENDS) r.ends += n;
    if (name === APPLY) r.apply += n;
  }
  return { samples: r.samples, ends: r.ends / r.samples, apply: r.apply / r.samples };
}

export const RATES = [10, 100, 1000].map((rate) => {
  const recordings = (data.profiles as Record<string, number[][]>)[rate].map(read);
  return { rate, recordings, samples: recordings.reduce((s, r) => s + r.samples, 0) / recordings.length };
});

export const standardError = (p: number, n: number): number => Math.sqrt((p * (1 - p)) / n);

/** Mean share of the two functions at 1000 Hz: what the band is drawn around. */
export const CENTRE = RATES[2].recordings.reduce((s, r) => s + r.ends + r.apply, 0) / 10;

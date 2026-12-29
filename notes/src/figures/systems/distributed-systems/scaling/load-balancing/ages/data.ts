// Writes data.json: mean times from the model, five seeds of 400,000 requests each.
// Run by hand (some ten minutes): node data.ts
import { writeFileSync } from "node:fs";
import { meanTime, simulate, type Setting } from "./model.ts";

const SEEDS = [1, 2, 3, 4, 5];
const JOBS = 400_000;
const base = { n: 100, load: 0.9 };
const spread = (all: number[]) => [all.reduce((a, b) => a + b) / all.length, Math.min(...all), Math.max(...all)].map((x) => +x.toFixed(2));
const run = (s: Partial<Setting>, jobs = JOBS) => spread(SEEDS.map((seed) => meanTime({ ...base, d: 1, age: 0, ...s }, jobs, seed)));

const compare = [1, 2, 3, 4, 5, 7, 10, 20, 50, 100];
const ages = [0, 0.5, 1, 2, 5, 10, 20, 50];
// Comparing one server uses no counts, so the age can't matter.
const blind = run({ d: 1 });
// At 50 the herd takes long to settle: ten times as many requests there.
const means = ages.map((age) => compare.map((d) => (d === 1 ? blind : run({ d, age }, age === 50 ? 10 * JOBS : JOBS))));

// Several balancers: by what each has sent, alone or added to the servers' reports.
const balancers = [1, 2, 4, 10, 30, 100];
const reports = [1, 2, 5, 10, 20];
const alone = {
  turn: balancers.map((b) => run({ sees: "turn", balancers: b })),
  "inflight-2": balancers.map((b) => run({ sees: "inflight", d: 2, balancers: b })),
  "inflight-100": balancers.map((b) => run({ sees: "inflight", d: 100, balancers: b })),
};
const added = Object.fromEntries([2, 100].map((d) => [`own-${d}`, reports.map((age) => balancers.map((b) => run({ sees: "own", d, age, balancers: b })))]));

// Single numbers of the text.
/** Percentage of requests that go to a server which answers in no time. */
const quick = (d: number) =>
  spread(
    SEEDS.map((seed) => {
      let to = 0;
      let last = 0;
      simulate({ ...base, d, age: 0, sees: "inflight", quick: 1e-4 }, seed, (_t, sent) => sent >= JOBS, {
        change(_t, server, count) {
          if (server) return;
          if (count > last) to++;
          last = count;
        },
      });
      return (100 * to) / JOBS;
    }),
  );
const text = {
  "two for a fifth of the requests, age 50": run({ d: 1.2, age: 50 }),
  "load 0.5, random": run({ d: 1, load: 0.5 }),
  "load 0.5, two, age 5": run({ d: 2, load: 0.5, age: 5 }),
  "load 0.5, two, age 10": run({ d: 2, load: 0.5, age: 10 }),
  "report, less answered, 10 balancers": run({ sees: "net", d: 100, age: 10, balancers: 10 }),
  "quick server, two": quick(2),
  "quick server, all": quick(100),
};
writeFileSync(new URL("data.json", import.meta.url), JSON.stringify({ ...base, jobs: JOBS, seeds: SEEDS.length, compare, ages, means, balancers, reports, alone, added, text }).replace(/\],\[\[/g, "],\n[[") + "\n");

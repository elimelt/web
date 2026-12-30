// Four walks that agree on a wrong answer, and the usual tests on them.
//   node trap.mjs voyage-of-the-beagle.txt > trap.txt      about a minute
// The tests are those of Vehtari et al. (2021): R-hat on halves of the walks after their values were replaced by
// normal scores of their ranks, once as they are and once folded at the median, and the effective size that
// counts the differences between the walks as well.
import { RIGHT, beagle, mean, model, pct, readRight, say, variance } from "./common.mjs";
const { symbols, letters, apply, pairs, score, clean, random, randomKey, start, step } = model;
const book = beagle(process.argv[2]);
const LONG = clean(book.slice(book.indexOf("the natural history of these islands is eminently"), book.indexOf("new beings on this earth") + 24));
const text = symbols(LONG), right = score(pairs(text), RIGHT), next = random(4);
const TRIES = 250_000, SKIP = 50_000, EVERY = 20;
// A score is a running sum, so equal keys can differ in the last digits. Rounding makes them ties for the ranks again.
/** Walks that end this far below the right key are stuck. */
const LOW = -20;

/** Inverse of the normal distribution function, by bisection on a table of erf values. */
const NORMAL = (() => {
  const xs = [], ps = [];
  let p = 0;
  for (let x = -8; x <= 8; x += 1e-3) { xs.push(x); ps.push(p); p += Math.exp(-((x + 5e-4) ** 2) / 2) * 1e-3 / Math.sqrt(2 * Math.PI); }
  return (q) => { let lo = 0, hi = ps.length - 1; while (hi - lo > 1) { const m = (lo + hi) >> 1; ps[m] < q ? (lo = m) : (hi = m); } return xs[lo] + ((q - ps[lo]) / (ps[hi] - ps[lo] || 1)) * 1e-3; };
})();
export function normalScores(chains) {
  const all = chains.flat(), order = all.map((_, i) => i).sort((i, j) => all[i] - all[j]), out = new Array(all.length);
  for (let i = 0; i < order.length; ) {
    let j = i;
    while (j < order.length && all[order[j]] === all[order[i]]) j++;
    const z = NORMAL(((i + 1 + j) / 2 - 3 / 8) / (all.length + 1 / 4));
    for (; i < j; i++) out[order[i]] = z;
  }
  let at = 0;
  return chains.map((c) => out.slice(at, (at += c.length)));
}
const split = (chains) => chains.flatMap((x) => [x.slice(0, x.length / 2), x.slice(x.length / 2)]);
/** Variance within the chains, and the pooled estimate that also counts the distance between them. */
function spread(chains) {
  const n = chains[0].length, within = mean(chains.map(variance));
  return { n, within, pooled: ((n - 1) / n) * within + variance(chains.map(mean)) };
}
const plainRhat = (chains) => { const { within, pooled } = spread(chains); return Math.sqrt(pooled / within); };
export function rhat(chains) {
  const halves = split(chains), sorted = halves.flat().sort((a, b) => a - b), median = sorted[sorted.length / 2];
  return Math.max(plainRhat(normalScores(halves)), plainRhat(normalScores(halves.map((c) => c.map((x) => Math.abs(x - median))))));
}
export function effective(chains) {
  const z = normalScores(split(chains)), { n, within, pooled } = spread(z), means = z.map(mean);
  const rho = (lag) => {
    let sum = 0;
    z.forEach((c, m) => { let s = 0; for (let i = 0; i + lag < n; i++) s += (c[i] - means[m]) * (c[i + lag] - means[m]); sum += s / (n - 1); });
    return 1 - (within - sum / z.length) / pooled;
  };
  let tau = -1, last = Infinity;
  for (let lag = 0; lag + 1 < n; lag += 2) {
    const two = (lag ? rho(lag) : 1) + rho(lag + 1);
    if (two < 0) break;
    last = Math.min(last, two);
    tau += 2 * last;
  }
  return (z.length * n) / tau;
}

function four(keys) {
  const walks = keys.map((key) => {
    const w = start(text, key, next), trace = [];
    while (w.tries < TRIES) { step(w); if (w.tries > SKIP && w.tries % EVERY === 0) trace.push(Math.round((w.score - right) * 1e6) / 1e6); }
    return { key: w.key, trace, score: mean(trace), end: w.score - right };
  });
  const traces = walks.map((w) => w.trace);
  return { walks, rhat: rhat(traces), size: effective(traces) };
}
const passes = ({ rhat, size }) => rhat < 1.01 && size > 400;
const low = (w) => w.score < LOW;
const report = (name, { walks, rhat, size }) => {
  say(`${name}\n   R-hat of the score ${rhat.toFixed(4)}, effective draws ${Math.round(size)}`);
  say(`   average score ${walks.map((w) => w.score.toFixed(1)).join(" ")} from the right key, that is 10^${walks.map((w) => (w.score / Math.LN10).toFixed(1)).join(" 10^")}; letters read right ${walks.map((w) => pct(readRight(text, w.key))).join(" ")}`);
  walks.forEach((w) => say(`   ends ${w.end.toFixed(1)} from it, reading: ${letters(apply(w.key, text)).slice(0, 78)}`));
};
const climb = () => { const w = start(text, randomKey(next), next, true); for (let idle = 0; idle < 5000; ) idle = step(w).taken ? 0 : idle + 1; return w; };

say(`a passage of ${text.filter((s) => s).length} letters; four walks of ${TRIES.toLocaleString("en-US")} tries each time, the first ${SKIP.toLocaleString("en-US")} dropped, the score kept every ${EVERY} tries`);
say("the tests: R-hat below 1.01 and more than 400 effective draws, for the score");
const climbs = Array.from({ length: 200 }, climb), stuck = climbs.filter((w) => w.score < right + LOW);
say(`\n200 climbs from random keys: ${stuck.length} end more than 20 below the right key`);
const groups = stuck.map((c) => four([c.key, c.key, c.key, c.key]));
const wrong = groups.filter(({ walks }) => walks.every(low)), fooled = wrong.filter(passes);
say(`four walks from where each of these ${groups.length} ended: all four stay more than 20 below in ${wrong.length} cases, and ${fooled.length} of these pass both tests; some but not all stay below in ${groups.filter(({ walks }) => walks.some(low)).length - wrong.length}`);
if (fooled.length) report("The first of those that pass:", fooled[0]);
report("Four walks from the right key:", four([RIGHT, RIGHT, RIGHT, RIGHT]));

const loose = Array.from({ length: 50 }, () => four([1, 2, 3, 4].map(() => randomKey(next))));
const good = loose.filter(passes), bad = loose.filter((g) => !passes(g));
say(`\n50 times four walks from four random keys: ${good.length} pass both tests, and in ${good.filter(({ walks }) => !walks.some(low)).length} of those all four are at the right key`);
say(`of the ${bad.length} that fail, ${bad.filter(({ walks }) => walks.some(low)).length} have at least one stuck walk; stuck walks in all: ${loose.flatMap((g) => g.walks).filter(low).length} of 200; groups with all four stuck: ${loose.filter(({ walks }) => walks.every(low)).length}`);

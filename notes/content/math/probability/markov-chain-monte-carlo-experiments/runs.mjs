// The long runs behind the note, with the same model.ts that the figure uses. check.py tests that model.
//   node runs.mjs voyage-of-the-beagle.txt > runs.txt      about two minutes; also writes shares.json
// The text is Project Gutenberg eBook 944, Darwin's Voyage of the Beagle. The pair counts are from another book.

import { readFileSync, writeFileSync } from "node:fs";
const { PASSAGE, begin, advance, SYMBOLS, clean, symbols, letters, apply, pairs, score, random, randomKey, start, step } = await import(
  new URL("../../../../src/figures/math/probability/markov-chain-monte-carlo/decoder/model.ts", import.meta.url)
);

const raw = readFileSync(process.argv[2], "latin1");
const from = raw.indexOf("\n", raw.indexOf("*** START OF THIS"));
const book = clean(raw.slice(from, raw.indexOf("*** END OF THIS")));
const RIGHT = Uint8Array.from({ length: SYMBOLS }, (_, i) => i);
const say = (...line) => console.log(...line);
const mean = (list) => list.reduce((a, b) => a + b, 0) / list.length;
const variance = (list) => { const m = mean(list); return list.reduce((s, x) => s + (x - m) ** 2, 0) / (list.length - 1); };
const share = (list, test) => `${list.filter(test).length} of ${list.length}`;
const pct = (x) => `${(100 * x).toFixed(1)}%`;

/** Whole words from a random place, with at least this many letters. */
function passage(count, next) {
  let i = book.indexOf(" ", Math.floor(next() * (book.length - 3 * count))) + 1;
  const first = i;
  for (let seen = 0; seen < count || book[i] !== " "; i++) if (book[i] !== " ") seen++;
  return book.slice(first, i);
}
/** Share of the text's letters that a key reads right. */
function readRight(text, key) {
  let all = 0, good = 0;
  for (const s of text) if (s) { all++; good += key[s] === s; }
  return good / all;
}
// Every text is left unenciphered: from a random key, a walk does the same whichever cipher was used.

say("== The passage at the top of the note");
const TOP = clean(book.slice(book.indexOf("seeing every height crowned"), book.indexOf("new beings on this earth") + 24));
{
  const text = symbols(TOP), goal = score(pairs(text), RIGHT);
  say(`${TOP.length} characters, ${text.filter((s) => s).length} letters, log chance with the right key ${goal.toFixed(1)}`);
  const next = random(1), firsts = [], ends = [];
  for (let i = 0; i < 200; i++) {
    const w = start(text, randomKey(next), next);
    let first = Infinity;
    while (w.tries < 100000) { step(w); if (first === Infinity && w.score >= goal - 1e-6) first = w.tries; }
    firsts.push(first); ends.push(w.score - goal);
  }
  firsts.sort((a, b) => a - b);
  say(`200 walks from random keys reach the score of the right key: ${share(firsts, (f) => f <= 10000)} within 10,000 tries, ${share(firsts, (f) => f <= 100000)} within 100,000`);
  const done = firsts.filter((f) => f < Infinity);
  say(`tries needed by those that do: median ${done[Math.floor(done.length / 2)]}, a tenth under ${done[Math.floor(done.length / 10)]}, a tenth over ${done[Math.floor(done.length * 0.9)]}`);
  say(`after 100,000 tries: ${share(ends, (e) => e < -20)} walks are more than 20 below the right key`);
}

{
  if (PASSAGE !== TOP) throw new Error("the figure shows another text");
  for (const climb of [false, true]) {
    const run = begin(PASSAGE, 12, climb);
    while (run.walk.tries < 10000 && run.walk.score < run.goal - 1e-6) advance(run, 1);
    say(`the figure's first key, ${climb ? "climb" : "walk"}: ${run.walk.tries} tries, ${run.better} better and ${run.worse} worse keys taken, ${pct(readRight(run.cipher.map((s) => run.right[s]), run.walk.key.map((_, s) => run.walk.key[run.right.indexOf(s)])))} of the letters right`);
  }
}

say("\n== Finding the key: 200 passages of each length, 10,000 tries for each method");
say("read right = at least 90% of the letters. climb x N = a new random key after 1,500 tries without a better one, best key kept.");
say("heated = odds to the power 0.02 + 0.98 u^2, where u is the share of the tries done");
for (const count of [100, 200, 400, 800, 1600]) {
  const next = random(count), solved = { climb: 0, "climb x N": 0, walk: 0, heated: 0 };
  const above = { climb: 0, "climb x N": 0, walk: 0, heated: 0 };
  let sweeps = 0, better = 0;
  for (let i = 0; i < 200; i++) {
    const text = symbols(passage(count, next)), goal = score(pairs(text), RIGHT);
    for (const method of Object.keys(solved)) {
      const w = start(text, randomKey(next), next, method.startsWith("climb"));
      let best = w.score, key = w.key.slice(), idle = 0;
      while (w.tries < 10000) {
        if (method === "heated") w.power = 0.02 + 0.98 * (w.tries / 10000) ** 2;
        idle = step(w).taken ? 0 : idle + 1;
        if (w.score > best + 1e-9) { best = w.score; key = w.key.slice(); }
        if (method === "climb x N" && idle === 1500) { w.key = randomKey(next); w.score = score(w.counts, w.key); idle = 0; sweeps++; }
      }
      solved[method] += readRight(text, w.climb ? key : w.key) >= 0.9;
      above[method] += best >= goal - 1e-6;
      if (method === "heated") better += best > goal + 1e-6;
    }
  }
  say(`${String(count).padStart(5)} letters: ${Object.entries(solved).map(([m, n]) => `${m} ${n / 2}% (${above[m] / 2}% as good as the right key)`).join(", ")}; restarts per text ${(sweeps / 200).toFixed(1)}; heated found a key better than the right one ${better / 2}%`);
}

/** Tempered walks: the coldest is the posterior, neighbours trade keys. A second method that crosses gaps. */
const POWERS = [1, 0.8, 0.63, 0.5, 0.4, 0.3, 0.2];
function tempered(text, rounds, next) {
  const ws = POWERS.map((power) => Object.assign(start(text, randomKey(next), next), { power }));
  const shares = new Float64Array(SYMBOLS * SYMBOLS);
  let kept = 0, best = -Infinity;
  for (let r = 0; r < rounds; r++) {
    for (const w of ws) for (let i = 0; i < 12; i++) step(w);
    for (let i = 0; i + 1 < ws.length; i++) {
      const [x, y] = [ws[i], ws[i + 1]];
      if (next() < Math.exp((x.power - y.power) * (y.score - x.score))) { [x.key, y.key] = [y.key, x.key]; [x.score, y.score] = [y.score, x.score]; }
    }
    best = Math.max(best, ws[0].score);
    if (r >= rounds / 5) { kept++; for (let s = 1; s < SYMBOLS; s++) shares[s * SYMBOLS + ws[0].key[s]]++; }
  }
  return { shares: shares.map((n) => n / kept), best };
}
const top = (shares, s, least = 0.03) => [...shares.slice(s * SYMBOLS, (s + 1) * SYMBOLS)].map((p, i) => [letters([i]), p]).filter(([, p]) => p >= least).sort((a, b) => b[1] - a[1]);

say("\n== The short message");
const SHORT = "the train leaves from platform nine at half past seven so pack a warm coat and wait by the clock";
const text = symbols(SHORT), used = [...new Set(text)].filter((s) => s).sort((a, b) => a - b);
const goal = score(pairs(text), RIGHT);
const N = 1_000_000, DROP = 200_000;
{
  const next = random(2), runs = [1, 2].map(() => tempered(text, 150000, next));
  const shares = runs[0].shares.map((p, i) => (p + runs[1].shares[i]) / 2);
  say(`${text.filter((s) => s).length} letters, ${used.length} different ones. Best key found: ${(runs[0].best - goal).toFixed(2)} above the right one.`);
  { const g = random(5), w = Object.assign(start(text, RIGHT, g), { power: 0.6 }); let high = w.score, key = RIGHT; while (w.tries < 2_000_000) { step(w); w.power = 0.6 + 0.4 * (w.tries % 1000 / 1000); if (w.score > high) { high = w.score; key = w.key.slice(); } }
    say(`  with it the message reads "${letters(apply(key, text))}" (${(high - goal).toFixed(2)}, ${Math.round(Math.exp(high - goal)).toLocaleString("en-US")} times as likely)`); }
  say(`Largest difference between two tempered runs: ${Math.max(...shares.map((_, i) => used.includes(Math.floor(i / SYMBOLS)) ? Math.abs(runs[0].shares[i] - runs[1].shares[i]) : 0)).toFixed(3)}`);
  for (const s of used) say(`  ${letters([s])} is read as ${top(shares, s).map(([c, p]) => `${c} ${pct(p)}`).join(", ")}`);
  writeFileSync(new URL("shares.json", import.meta.url), JSON.stringify({ message: SHORT, shares: Object.fromEntries(used.map((s) => [letters([s]), Object.fromEntries(top(shares, s, 0.01).map(([c, p]) => [c, Number(p.toFixed(3))]))])) }, null, 1) + "\n");

  say(`Plain walks: 20 from random keys, ${N.toLocaleString("en-US")} tries each, the first ${DROP.toLocaleString("en-US")} dropped`);
  const walks = [], rates = [], crossings = [];
  const [K, Y] = symbols("ky");
  for (let c = 0; c < 20; c++) {
    const g = random(100 + c), w = start(text, randomKey(g), g), seen = new Float64Array(SYMBOLS * SYMBOLS);
    let taken = 0, side = 0, crossed = 0;
    while (w.tries < N) {
      const t = step(w);
      if (w.tries <= DROP) continue;
      taken += t.taken;
      for (const s of used) seen[s * SYMBOLS + w.key[s]]++;
      const now = w.key[K];
      if ((now === K || now === Y) && now !== side) { crossed += side > 0; side = now; }
    }
    walks.push(seen.map((n) => n / (N - DROP))); rates.push(taken / (N - DROP)); crossings.push(crossed);
  }
  say(`share of tries that changed the key: ${pct(Math.min(...rates))} to ${pct(Math.max(...rates))}`);
  say(`changes between k read as y and k read as k, per walk: ${crossings.join(" ")}`);
  for (const [c, p] of [["k", "y"], ["k", "k"], ["f", "o"], ["b", "c"], ["l", "l"], ["i", "i"], ["r", "r"], ["n", "n"]]) {
    const at = symbols(c)[0] * SYMBOLS + symbols(p)[0], list = walks.map((w) => w[at]), true_ = shares[at];
    const off = mean(list.map((x) => (x - true_) ** 2));
    say(`  ${c} read as ${p}: ${pct(true_)} by the tempered runs; the walks say ${list.map((x) => Math.round(100 * x)).join(" ")}; typical error ${Math.sqrt(off).toFixed(3)}, as good as ${(true_ * (1 - true_) / off).toFixed(0)} independent draws`);
  }
}

say("\n== Are the shares honest? 200 passages of about 100 letters, tempered runs");
{
  const next = random(3), bins = Array.from({ length: 10 }, () => [0, 0, 0]);
  for (let i = 0; i < 200; i++) {
    const t = symbols(passage(100, next)), { shares } = tempered(t, 6000, next);
    for (const s of new Set(t)) if (s) for (let p = 1; p < SYMBOLS; p++) {
      const v = shares[s * SYMBOLS + p], bin = bins[Math.min(9, Math.floor(v * 10))];
      if (v > 0) { bin[0]++; bin[1] += v; bin[2] += p === s; }
    }
  }
  bins.forEach(([n, said, right], i) => say(`  share ${i * 10} to ${i * 10 + 10}%: ${n} readings, average share ${pct(said / n)}, right ${pct(right / n)} (standard error ${pct(Math.sqrt((right / n) * (1 - right / n) / n))})`));
}

say("\n== Four walks that agree on a wrong answer");
{
  const LONG = clean(book.slice(book.indexOf("the natural history of these islands is eminently"), book.indexOf("new beings on this earth") + 24));
  const t = symbols(LONG), right = score(pairs(t), RIGHT), next = random(4);
  say(`the same passage from further back: ${LONG.length} characters, ${t.filter((s) => s).length} letters`);
  const TRIES = 250000, SKIP = 50000, EVERY = 20;
  /** Effective number of draws, from the autocorrelations summed until a pair of them is negative (Geyer). */
  const effective = (x) => {
    const m = mean(x), v = variance(x);
    const r = (lag) => { let sum = 0; for (let i = 0; i + lag < x.length; i++) sum += (x[i] - m) * (x[i + lag] - m); return sum / x.length / v; };
    let sum = 0;
    for (let lag = 1; lag < 3000; lag += 2) { const two = r(lag) + r(lag + 1); if (two < 0) break; sum += two; }
    return x.length / (1 + 2 * sum);
  };
  const four = (keys) => {
    const walks = keys.map((key) => {
      const w = start(t, key, next), trace = [], held = new Float64Array(SYMBOLS * SYMBOLS);
      let taken = 0;
      while (w.tries < TRIES) {
        const r = step(w);
        if (w.tries <= SKIP) continue;
        taken += r.taken;
        for (let s = 1; s < SYMBOLS; s++) held[s * SYMBOLS + w.key[s]]++;
        if (w.tries % EVERY === 0) trace.push(w.score);
      }
      return { key: w.key, trace, shares: held.map((n) => n / (TRIES - SKIP)), rate: taken / (TRIES - SKIP), score: mean(trace) - right };
    });
    const halves = walks.flatMap(({ trace: x }) => [x.slice(0, x.length / 2), x.slice(x.length / 2)]);
    const n = halves[0].length, within = mean(halves.map(variance)), between = n * variance(halves.map(mean));
    const apart = Math.max(...walks[0].shares.map((_, i) => Math.max(...walks.map((w) => w.shares[i])) - Math.min(...walks.map((w) => w.shares[i]))));
    return { walks, apart, rhat: Math.sqrt((((n - 1) / n) * within + between / n) / within) };
  };
  const report = (name, { walks, rhat, apart }) => {
    say(`${name}\n   split R-hat of the score ${rhat.toFixed(4)}; effective draws ${walks.map((w) => Math.round(effective(w.trace))).join(" ")}; tries that changed the key ${walks.map((w) => pct(w.rate)).join(" ")}`);
    say(`   average score ${walks.map((w) => w.score.toFixed(1)).join(" ")} from the right key; shares differ by at most ${apart.toFixed(3)}; letters read right ${walks.map((w) => pct(readRight(t, w.key))).join(" ")}`);
    say(`   reads: ${letters(apply(walks[0].key, t)).slice(0, 150)}`);
  };

  const climb = () => { const w = start(t, randomKey(next), next, true); for (let idle = 0; idle < 5000; ) idle = step(w).taken ? 0 : idle + 1; return w; };
  const climbs = Array.from({ length: 200 }, climb), low = climbs.filter((w) => w.score < right - 20);
  say(`200 climbs on it: ${low.length} end more than 20 below the right key`);
  const fours = low.slice(0, 40).map((c) => ({ from: c.key, ...four([c.key, c.key, c.key, c.key]) }));
  const wrong = fours.filter(({ walks }) => walks.every((w) => w.score < -20));
  const passes = ({ rhat, walks }) => rhat < 1.01 && walks.reduce((sum, w) => sum + effective(w.trace), 0) > 400;
  const fooled = wrong.filter(passes);
  say(`from where each of the first ${fours.length} of those ended, four walks of ${TRIES.toLocaleString("en-US")} tries, the first ${SKIP.toLocaleString("en-US")} dropped:`);
  say(`all four stay more than 20 below in ${wrong.length} cases, and in ${fooled.length} of these split R-hat is below 1.01 and there are over 400 effective draws`);
  if (fooled.length) report("The first of these:", fooled[0]);
  report("Four walks from the right key:", four([RIGHT, RIGHT, RIGHT, RIGHT]));
  const loose = Array.from({ length: 20 }, () => four([1, 2, 3, 4].map(() => randomKey(next))));
  const good = loose.filter(passes);
  say(`20 times four walks from random keys: ${good.length} pass both tests, and in ${good.filter(({ walks }) => walks.every((w) => w.score > -20)).length} of those all four are at the right key`);
  say(`of the 80 walks, ${loose.flatMap(({ walks }) => walks).filter((w) => w.score < -20).length} are stuck`);
}

// The long runs behind the note, with the same model.ts that the figure uses.
//   node runs.mjs voyage-of-the-beagle.txt > runs.txt      about three minutes; also writes shares.json and spread.json
import { writeFileSync } from "node:fs";
import { RIGHT, beagle, mean, model, passage, pct, readRight, say, variance } from "./common.mjs";
const { PASSAGE, LAST, begin, advance, change, SYMBOLS, clean, symbols, letters, apply, pairs, score, random, randomKey, start, step } = model;
const book = beagle(process.argv[2]);
const share = (list, test) => `${list.filter(test).length} of ${list.length}`;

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
    advance(run, LAST, (r) => r.walk.score >= r.goal - 1e-6);
    say(`the figure's first key, ${climb ? "climb" : "walk"}: ${run.walk.tries} tries, ${run.better} better, ${run.same} equal and ${run.worse} worse keys taken, ${pct(model.readRight(run))} of the letters right`);
    let up = 0, same = 0, down = 0;
    for (let a = 1; a < SYMBOLS; a++) for (let b = a + 1; b < SYMBOLS; b++) { const d = change(run.walk.counts, run.walk.key, a, b); d > 1e-9 ? up++ : d < -1e-9 ? down++ : same++; }
    say(`   from its last key, ${up} swaps would be better, ${same} equal and ${down} worse`);
  }
  // The keys that the figure's buttons give: seeds 12, 13, 14 and on.
  const all = (climb, first, n) => Array.from({ length: n }, (_, i) => { const run = begin(PASSAGE, first + i, climb); advance(run, LAST); return model.readRight(run); });
  const ends = all(false, 12, 1000), read = (e) => e >= 0.9;
  say(`the figure's first 1000 random keys, ${LAST.toLocaleString("en-US")} tries: ${share(ends, read)} walks and ${share(all(true, 12, 1000), read)} climbs read at least 90% of the letters`);
  say(`the 20 keys after the first, which one press of its button tries: ${share(all(false, 13, 20), read)} walks`);
  const lost = ends.filter((e) => e < 0.9).sort((a, b) => a - b);
  say(`   of the ${lost.length} others, half read less than ${pct(lost[Math.floor(lost.length / 2)])} right, and ${lost.filter((e) => e >= 0.8).length} read 80% or more`);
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
  const next = random(2), runs = Array.from({ length: 10 }, () => tempered(text, 300000, next));
  const shares = runs[0].shares.map((_, i) => mean(runs.map((r) => r.shares[i])));
  const asked = shares.map((_, i) => i).filter((i) => used.includes(Math.floor(i / SYMBOLS)));
  say(`${text.filter((s) => s).length} letters, ${used.length} different ones. Best key found: ${(Math.max(...runs.map((r) => r.best)) - goal).toFixed(2)} above the right one.`);
  { const g = random(5), w = Object.assign(start(text, RIGHT, g), { power: 0.6 }); let high = w.score, key = RIGHT; while (w.tries < 2_000_000) { step(w); w.power = 0.6 + 0.4 * (w.tries % 1000 / 1000); if (w.score > high) { high = w.score; key = w.key.slice(); } }
    say(`  with it the message reads "${letters(apply(key, text))}" (${(high - goal).toFixed(2)}, ${Math.round(Math.exp(high - goal)).toLocaleString("en-US")} times as likely)`); }
  const wide = (i) => runs.map((r) => r.shares[i]);
  say(`The shares are the mean of ${runs.length} tempered runs of ${(300000 * 12).toLocaleString("en-US")} tries per power. Largest difference between two runs ${Math.max(...asked.map((i) => Math.max(...wide(i)) - Math.min(...wide(i)))).toFixed(3)}, largest standard error of a mean ${Math.max(...asked.map((i) => Math.sqrt(variance(wide(i)) / runs.length))).toFixed(4)}`);
  for (const s of used) say(`  ${letters([s])} is read as ${top(shares, s).map(([c, p]) => `${c} ${pct(p)}`).join(", ")}`);
  writeFileSync(new URL("shares.json", import.meta.url), JSON.stringify({ message: SHORT, shares: Object.fromEntries(used.map((s) => [letters([s]), Object.fromEntries(top(shares, s, 0.01).map(([c, p]) => [c, Number(p.toFixed(3))]))])) }, null, 1) + "\n");

  say(`Plain walks: 20 from random keys, ${N.toLocaleString("en-US")} tries each, the first ${DROP.toLocaleString("en-US")} dropped`);
  const walks = [], rates = [], idles = [], crossings = [];
  const [K, Y] = symbols("ky");
  for (let c = 0; c < 20; c++) {
    const g = random(100 + c), w = start(text, randomKey(g), g), seen = new Float64Array(SYMBOLS * SYMBOLS);
    let taken = 0, idle = 0, side = 0, crossed = 0;
    while (w.tries < N) {
      const t = step(w);
      if (w.tries <= DROP) continue;
      if (t.taken) used.includes(t.a) || used.includes(t.b) ? taken++ : idle++;
      for (const s of used) seen[s * SYMBOLS + w.key[s]]++;
      const now = w.key[K];
      if ((now === K || now === Y) && now !== side) { crossed += side > 0; side = now; }
    }
    walks.push(seen.map((n) => n / (N - DROP))); rates.push(taken / (N - DROP)); idles.push(idle / (N - DROP)); crossings.push(crossed);
  }
  say(`share of tries that changed the reading: ${pct(Math.min(...rates))} to ${pct(Math.max(...rates))}; that swapped two letters the message does not have: ${pct(Math.min(...idles))} to ${pct(Math.max(...idles))}`);
  say(`walks that never changed between k read as y and k read as k: ${crossings.filter((n) => n === 0).length} of 20`);
  const spread = [];
  say(`changes between k read as y and k read as k, per walk: ${crossings.join(" ")}`);
  for (const [c, p] of [["k", "y"], ["k", "k"], ["f", "o"], ["b", "c"], ["l", "l"], ["i", "i"], ["r", "r"], ["n", "n"]]) {
    const at = symbols(c)[0] * SYMBOLS + symbols(p)[0], list = walks.map((w) => w[at]), true_ = shares[at];
    const off = mean(list.map((x) => (x - true_) ** 2));
    say(`  ${c} read as ${p}: ${pct(true_)} by the tempered runs; the walks say ${list.map((x) => Math.round(100 * x)).join(" ")}; typical error ${Math.sqrt(off).toFixed(3)}, as good as ${(true_ * (1 - true_) / off).toFixed(0)} independent draws`);
    spread.push({ letter: c, read: p, share: Number(true_.toFixed(3)), worth: Math.round(true_ * (1 - true_) / off), walks: list.map((x) => Number(x.toFixed(3))) });
  }
  writeFileSync(new URL("spread.json", import.meta.url), JSON.stringify(spread, null, 1).replace(/\n\s+(?=[\d\]])/g, " ") + "\n");
}

say("\n== Are the shares honest? 200 passages of about 100 letters, tempered runs");
{
  const next = random(3), bins = Array.from({ length: 10 }, () => [0, 0, 0]);
  for (let i = 0; i < 200; i++) {
    const t = symbols(passage(book, 100, next)), { shares } = tempered(t, 6000, next);
    for (const s of new Set(t)) if (s) for (let p = 1; p < SYMBOLS; p++) {
      const v = shares[s * SYMBOLS + p], bin = bins[Math.min(9, Math.floor(v * 10))];
      if (v > 0) { bin[0]++; bin[1] += v; bin[2] += p === s; }
    }
  }
  bins.forEach(([n, said, right], i) => say(`  share ${i * 10} to ${i * 10 + 10}%: ${n} readings, average share ${pct(said / n)}, right ${pct(right / n)} (standard error ${pct(Math.sqrt((right / n) * (1 - right / n) / n))})`));
}

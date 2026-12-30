// Which method finds the key? 1,000 passages of each length, 10,000 tries for each method.
//   node search.mjs voyage-of-the-beagle.txt > search.txt      about two minutes
import { RIGHT, beagle, model, passage, readRight, say } from "./common.mjs";
const { symbols, pairs, score, random, randomKey, start, step } = model;
const book = beagle(process.argv[2]);
const PASSAGES = 1000, TRIES = 10000;
const share = (n, of = PASSAGES) => `${(100 * n / of).toFixed(1)}%`;

say(`${PASSAGES} passages of each length, ${TRIES.toLocaleString("en-US")} tries for each method`);
say("read right = at least 90% of the letters. again = a new random key after 1,500 tries without a better one, best key kept.");
say("cooled = ratios to the power 0.02 + 0.98 u^2, where u is the share of the tries done. The standard error is at most 1.6 points.");
for (const count of [100, 200, 400, 800, 1600]) {
  const next = random(count), solved = { climb: 0, again: 0, walk: 0, cooled: 0 };
  let restarts = 0, failed = 0, likelier = 0, real = 0, taken = 0;
  for (let i = 0; i < PASSAGES; i++) {
    const text = symbols(passage(book, count, next)), goal = score(pairs(text), RIGHT);
    for (const method of Object.keys(solved)) {
      const w = start(text, randomKey(next), next, method === "climb" || method === "again");
      let best = w.score, key = w.key.slice(), idle = 0;
      while (w.tries < TRIES) {
        if (method === "cooled") w.power = 0.02 + 0.98 * (w.tries / TRIES) ** 2;
        const t = step(w);
        idle = t.taken ? 0 : idle + 1;
        if (method === "cooled" && w.tries <= 300 && t.change < 0) { real++; taken += t.taken; }
        if (w.score > best + 1e-9) { best = w.score; key = w.key.slice(); }
        if (method === "again" && idle === 1500) { w.key = randomKey(next); w.score = score(w.counts, w.key); idle = 0; restarts++; }
      }
      const right = readRight(text, w.climb ? key : w.key) >= 0.9;
      solved[method] += right;
      if (method === "cooled" && !right) { failed++; likelier += w.score > goal; }
    }
  }
  say(`${String(count).padStart(5)} letters: ${Object.entries(solved).map(([m, n]) => `${m} ${share(n)}`).join(", ")}; new starts per passage ${(restarts / PASSAGES).toFixed(1)}`);
  say(`      cooled walks that failed: ${failed}, and ${likelier} of them ended at a key likelier than the right one; worse swaps taken in their first 300 tries: ${share(taken, real)}`);
}

// Is a short text enough to tell the right key from the others? Twenty cooled walks look for the likeliest one.
say("\nthe likeliest key met by 20 cooled walks, for 200 passages of each length");
for (const count of [100, 200]) {
  const next = random(count + 1);
  let likelier = 0, read = 0, short = 0;
  for (let i = 0; i < 200; i++) {
    const text = symbols(passage(book, count, next)), goal = score(pairs(text), RIGHT);
    let best = -Infinity, key = RIGHT;
    for (let r = 0; r < 20; r++) {
      const w = start(text, randomKey(next), next);
      while (w.tries < TRIES) {
        w.power = 0.02 + 0.98 * (w.tries / TRIES) ** 2;
        step(w);
        if (w.score > best) { best = w.score; key = w.key.slice(); }
      }
    }
    likelier += best > goal + 1e-6; short += best < goal - 1e-6;
    read += readRight(text, key) >= 0.9;
  }
  say(`${String(count).padStart(5)} letters: likelier than the right key in ${share(likelier, 200)}, less likely in ${share(short, 200)}; it reads at least 90% of the letters in ${share(read, 200)}`);
}

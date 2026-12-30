// Runs this engine's own sort(() => Math.random() - 0.5) through every
// sequence of coin flips it can ask for. Exact, nothing is sampled.
// node sort-coins.mjs > sort-coins.txt
class Fork extends Error {}

function audit(n) {
  const chance = new Map();
  const todo = [[]];
  let flips = 0;
  let runs = 0;
  while (todo.length) {
    const script = todo.pop();
    let k = 0;
    const flip = () => {
      if (k === script.length) throw new Fork();
      return script[k++] ? 1 : -1;
    };
    try {
      const order = Array.from({ length: n }, (_, i) => i + 1).sort(flip).join("");
      chance.set(order, (chance.get(order) ?? 0) + 2 ** -script.length);
      flips = Math.max(flips, script.length);
      runs++;
    } catch (e) {
      if (!(e instanceof Fork)) throw e;
      todo.push([...script, 0], [...script, 1]);
    }
  }
  return { chance, flips, runs };
}

console.log(`node ${process.version}, V8 ${process.versions.v8}`);
for (const n of [3, 4, 5, 6]) {
  const { chance, flips, runs } = audit(n);
  const list = [...chance].sort((a, b) => b[1] - a[1]);
  const orders = list.length;
  const total = list.reduce((s, [, p]) => s + p, 0);
  console.log(`\n${n} items: ${runs} runs of up to ${flips} flips, ${orders} orders, total ${total}`);
  const show = (l) => l.map(([o, p]) => `${o} ${p * 2 ** flips}/${2 ** flips}`).join("  ");
  console.log(n < 5 ? show(list) : `most ${show(list.slice(0, 3))}\nleast ${show(list.slice(-3))}`);
  console.log(`most / fair ${(list[0][1] * orders).toFixed(2)}, least / fair ${(list.at(-1)[1] * orders).toFixed(2)}`);
  console.log("chance that item (row) ends in place (column):");
  for (let i = 1; i <= n; i++) {
    const row = Array.from({ length: n }, (_, j) => list.reduce((s, [o, p]) => s + (o[j] === String(i) ? p : 0), 0));
    console.log(i, row.map((p) => p.toFixed(4)).join(" "));
  }
}

// For three items: which pairs each run compares, and where it ends.
console.log("\n3 items, the pairs that sort() asks about in each run");
const open = [[]];
while (open.length) {
  const script = open.pop();
  const asked = [];
  try {
    const order = [1, 2, 3].sort((a, b) => {
      if (asked.length === script.length) throw new Fork();
      const up = script[asked.length];
      asked.push(`${a},${b}:${up ? "+" : "-"}`);
      return up ? 1 : -1;
    }).join("");
    console.log(`${asked.join(" ")} -> ${order}, probability 1/${2 ** script.length}`);
  } catch (e) {
    if (!(e instanceof Fork)) throw e;
    open.push([...script, 0], [...script, 1]);
  }
}

// The same with Math.random itself, as a check on the enumeration.
const N = 2_000_000;
const seen = new Map();
for (let t = 0; t < N; t++) {
  const o = [1, 2, 3].sort(() => Math.random() - 0.5).join("");
  seen.set(o, (seen.get(o) ?? 0) + 1);
}
console.log(`\n${N} calls with Math.random, 3 items: ${[...seen].sort((a, b) => b[1] - a[1]).map(([o, c]) => `${o} ${(c / N).toFixed(4)}`).join("  ")} (standard error 0.0003 or less)`);

// When does the last bit of a random sum settle, for three carry networks at
// 16, 32 and 64 bits? 10,000 pairs each. Every gate takes one unit and starts
// unknown; an AND settles early on a known 0, an OR on a known 1.
// Run: node settle.mjs > settle.jsonl

/** Which column joins with which, in order: [high, low]. */
const NETWORKS = {
  ripple(W) {
    return Array.from({ length: W - 1 }, (_, i) => [i + 1, i]);
  },
  "brent-kung"(W) {
    const out = [];
    for (let d = 1; d < W; d *= 2) for (let j = 2 * d - 1; j < W; j += 2 * d) out.push([j, j - d]);
    for (let d = W / 2; d >= 1; d /= 2) for (let j = 3 * d - 1; j < W; j += 2 * d) out.push([j, j - d]);
    return out;
  },
  "kogge-stone"(W) {
    const out = [];
    for (let d = 1; d < W; d *= 2) for (let j = W - 1; j >= d; j--) out.push([j, j - d]);
    return out;
  },
};

function build(network, W) {
  const gates = [];
  const add = (op, x, y) => 2 * W + gates.push([op, x, y]) - 1;
  const half = Array.from({ length: W }, (_, i) => add("^", i, W + i));
  const p = [...half];
  const g = half.map((_, i) => add("&", i, W + i));
  for (const [hi, lo] of NETWORKS[network](W)) {
    g[hi] = add("|", g[hi], add("&", p[hi], g[lo]));
    p[hi] = add("&", p[hi], p[lo]);
  }
  return { gates, outs: [...half.map((h, i) => (i ? add("^", h, g[i - 1]) : h)), g[W - 1]] };
}

const last = (ad, t) => Math.max(...ad.outs.map((o) => t[o]));

function depth(ad, W) {
  const t = new Array(2 * W).fill(0);
  for (const [, x, y] of ad.gates) t.push(1 + Math.max(t[x], t[y]));
  return last(ad, t);
}

function settled(ad, bits) {
  const v = [...bits];
  const t = v.map(() => 0);
  for (const [op, x, y] of ad.gates) {
    let when = Math.max(t[x], t[y]);
    if (op !== "^") {
      const decides = op === "|";
      if (v[x] === decides) when = Math.min(when, t[x]);
      if (v[y] === decides) when = Math.min(when, t[y]);
    }
    v.push(op === "^" ? v[x] !== v[y] : op === "&" ? v[x] && v[y] : v[x] || v[y]);
    t.push(when + 1);
  }
  return last(ad, t);
}

/** Mulberry32, a seeded generator of numbers in [0, 1). */
function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const n = 10000;
for (const W of [16, 32, 64])
  for (const arch of Object.keys(NETWORKS)) {
    const ad = build(arch, W);
    const seed = 12345 + W;
    const rand = mulberry32(seed);
    const d = Array.from({ length: n }, () => settled(ad, Array.from({ length: 2 * W }, () => rand() < 0.5)));
    d.sort((a, b) => a - b);
    const mean = +(d.reduce((s, x) => s + x, 0) / n).toFixed(2);
    console.log(JSON.stringify({ W, arch, maxDepth: depth(ad, W), n, seed, mean, p50: d[n / 2], p99: d[n * 0.99], max: d[n - 1] }));
  }

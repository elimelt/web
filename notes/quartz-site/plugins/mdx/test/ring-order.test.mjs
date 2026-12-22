// Checks the ring-order figure's alpha-beta model by brute force over every
// ring of the eight GPUs, against the closed forms in the note
// (gpu-interconnects, "The α–β cost model"), and against hand counts of the
// NIC crossings.
import assert from "node:assert/strict";
import { test } from "node:test";
import { load } from "./load.mjs";

const m = await load("components/ring-order/model.ts");

function* permutations(xs) {
  if (xs.length <= 1) {
    yield xs;
    return;
  }
  for (let i = 0; i < xs.length; i++) {
    for (const rest of permutations([...xs.slice(0, i), ...xs.slice(i + 1)])) yield [xs[i], ...rest];
  }
}

// Every ring, written from rank 0 (rotations are the same ring).
const rings = [...permutations([1, 2, 3, 4, 5, 6, 7])].map((p) => [0, ...p]);
const S = 2 ** 28;
const N = 8;

test("there are 7! rings from rank 0", () => {
  assert.equal(rings.length, 5040);
});

test("the fastest ring takes the closed form 2(N-1)/N S / B over the NIC", () => {
  let best = Infinity;
  let bestRings = 0;
  for (const r of rings) {
    const t = m.ringTime(r, S).total;
    if (t < best - 1e-9) {
      best = t;
      bestRings = 1;
    } else if (Math.abs(t - best) < 1e-9) bestRings++;
  }
  const ideal = ((2 * (N - 1)) / N) * (S / (50 * 1e3)); // µs
  assert.ok(Math.abs(best - (8.4 + 2 * (N - 1) * 14 + ideal)) < 1e-6);
  assert.ok(Math.abs(m.idealRingBandwidth(S) - ideal) < 1e-9);
  assert.ok(Math.abs(m.ringTime(m.NODE_AWARE, S).total - best) < 1e-9);
  // Rings that cross the link once each way: node A's four ranks contiguous
  // around the cycle. Rank 0 can sit at any of 4 places in that run, the other
  // three A ranks in 3! orders, the B ranks in 4!: 4 * 6 * 24.
  assert.equal(bestRings, 4 * 6 * 24);
});

test("ring time follows the number of NIC crossings, counted by hand", () => {
  const nodeOf = (r) => r % 2; // round-robin placement
  let worst = 0;
  for (const r of rings) {
    let c = 0;
    for (let i = 0; i < N; i++) if (nodeOf(r[i]) !== nodeOf(r[(i + 1) % N])) c++;
    assert.equal(m.loads(r).crossings, c);
    assert.equal(c % 2, 0);
    // c crossings put c/2 hops on each direction of the NIC link.
    const t = 8.4 + 2 * (N - 1) * (14 + (S / N) * (c / 2) / (50 * 1e3));
    assert.ok(Math.abs(m.ringTime(r, S).total - t) < 1e-6, r.join(","));
    worst = Math.max(worst, m.ringTime(r, S).total);
  }
  // Rank order alternates nodes: 8 crossings, the worst case, 4x the bandwidth term.
  assert.equal(m.loads(m.RANK_ORDER).crossings, 8);
  assert.ok(Math.abs(m.ringTime(m.RANK_ORDER, S).total - worst) < 1e-9);
  const bw = (o) => m.ringTime(o, S).bandwidth;
  assert.ok(Math.abs(bw(m.RANK_ORDER) / bw(m.NODE_AWARE) - 4) < 1e-12);
});

test("on uniform links the formulas reduce to the note's T_ring and T_binomial", () => {
  const B = 100;
  const a = 5;
  const hw = { bwNv: B, bwNet: B, alphaNv: a, alphaNvTree: a, alphaNet: a, base: 0 };
  for (const s of [1024, 1e6, 3e8]) {
    const ringNote = 2 * (N - 1) * a + ((2 * (N - 1)) / N) * (s / (B * 1e3));
    const treeNote = 2 * Math.ceil(Math.log2(N)) * a + 2 * Math.ceil(Math.log2(N)) * (s / (B * 1e3));
    for (const r of [m.NODE_AWARE, m.RANK_ORDER]) {
      // Crossing hops still share the single NIC, so only the node-aware ring matches.
      if (r === m.RANK_ORDER) continue;
      assert.ok(Math.abs(m.ringTime(r, s, hw).total - ringNote) < 1e-9);
    }
    assert.ok(Math.abs(m.treeTime(s, hw).total - treeNote) < 1e-9);
  }
});

test("hierarchical AllReduce crosses the NIC with S bytes per direction, once", () => {
  // ReduceScatter and AllGather inside a node: 2(G-1) steps of S/G over NVLink.
  // Between the two nodes: 2(M-1) = 2 steps, each carrying S/M through the NIC.
  const s = 2 ** 30;
  const expect = 8.4 + 6 * 3.4 + 2 * 14 + 6 * (s / 4 / (450 * 1e3)) + 2 * (s / 2 / (50 * 1e3));
  assert.ok(Math.abs(m.hierTime(s).total - expect) < 1e-6);
  // Its NIC traffic is S, against the best ring's 2(N-1)/N S = 1.75 S.
  const nicHier = 2 * (s / 2);
  const nicRing = 2 * (N - 1) * (s / N);
  assert.equal(nicRing / nicHier, 1.75);
});

test("the tree wins small messages and hierarchical wins large ones", () => {
  const small = m.times(m.RANK_ORDER, 1024);
  assert.ok(small.tree < small.hier && small.tree < small.best);
  // The note: hierarchical finishes first above about 170 KiB, the tree below.
  let cross = 0;
  for (let b = 1024; b < 2 ** 24; b += 64) {
    const t = m.times(null, b);
    if (t.hier < t.tree) {
      cross = b;
      break;
    }
  }
  assert.ok(cross > 165 * 1024 && cross < 175 * 1024, `${cross / 1024} KiB`);
  for (const b of [1024, 64 * 1024, 160 * 1024]) {
    const t = m.times(m.NODE_AWARE, b);
    assert.ok(t.tree < t.hier && t.tree < t.best);
  }
  for (const b of [180 * 1024, 2 ** 22, 2 ** 30]) {
    const t = m.times(m.NODE_AWARE, b);
    assert.ok(t.hier < t.tree && t.hier < t.best);
  }
  const large = m.times(m.RANK_ORDER, 2 ** 30);
  assert.ok(large.hier < large.best && large.best < large.tree && large.tree < large.ring);
});

test("render returns the finished figure with its controls disabled", async () => {
  const { render } = await load("components/ring-order/render.ts");
  const html = render({});
  assert.match(html, /^<figure class="ring-order" data-order="0,1,2,3,4,5,6,7">/);
  assert.equal((html.match(/class="ring-order-gpu /g) ?? []).length, 16);
  assert.ok(/<button type="button" name="undo" disabled>/.test(html));
  assert.ok(/<button type="button" name="clear" disabled>/.test(html));
  assert.ok(html.includes("A→B ×4"));
  assert.ok(html.includes("3.98×"));
  const aware = render({ order: "0,2,4,6,1,3,5,7" });
  assert.ok(aware.includes("A→B ×1") && aware.includes("1.00×"));
});

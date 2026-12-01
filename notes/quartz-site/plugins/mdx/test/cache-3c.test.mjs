// Checks the cache 3C figure against independent references: the raw Valgrind
// lackey output the encoded traces were made from, tallies from a separate
// Python simulator (sim3c.py, OrderedDict-based) over a grid of cache shapes
// and policies, BigInt arithmetic for the address split, and invariants of the
// three-C classification.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { gunzipSync } from "node:zlib";
import { load } from "./load.mjs";

const here = path.dirname(fileURLToPath(import.meta.url));
const exp = path.join(here, "../../../../content/hardware/computer-architecture/caches-experiments");
const fixture = JSON.parse(readFileSync(path.join(here, "cache-3c.fixture.json"), "utf8"));
const m = await load("components/cache-3c/model.ts");
const r = await load("components/cache-3c/render.ts");
const { mulberry32 } = await load("shared/random.ts");

function lackey(pitch) {
  const text = gunzipSync(readFileSync(path.join(exp, `lackey-transpose-64-p${pitch}.txt.gz`))).toString();
  return text
    .split("\n")
    .filter(Boolean)
    .map((l) => ({ op: l[1] === "S" ? 1 : 0, addr: parseInt(l.slice(3).split(",")[0], 16), size: Number(l.split(",")[1]) }));
}

function randomTrace(n, seed) {
  const r = mulberry32(seed);
  const out = [];
  for (let i = 0; i < n; i++) {
    const region = Math.floor(r() * 3);
    const base = [0x10000, 0x7ff000, 0x2000000][region];
    const span = [3000, 20000, 400][region];
    const addr = base + Math.floor(r() * span);
    const size = [1, 2, 4, 8, 16, 32][Math.floor(r() * 6)];
    out.push({ op: 0, addr, size });
  }
  return out;
}

test("encoded traces decode to exactly the matrix accesses lackey recorded", () => {
  for (const [name, pitch] of [["pitch64", 64], ["pitch65", 65]]) {
    const t = m.trace(name);
    const raw = lackey(pitch).filter((a) => m.matrixOf(t, a.addr) >= 0);
    assert.equal(t.accesses.length, raw.length);
    assert.equal(t.accesses.length, fixture.counts[name]);
    assert.equal(raw.length, 8192);
    for (let i = 0; i < raw.length; i++) assert.deepEqual(t.accesses[i], raw[i], `${name} access ${i}`);
  }
});

test("the random trace matches the one the Python reference generated", () => {
  const tr = randomTrace(fixture.random_trace.n, fixture.random_trace.seed);
  assert.deepEqual(tr.slice(0, 5).map((a) => a.addr), fixture.random_trace.first[0]);
  assert.deepEqual(tr.slice(0, 5).map((a) => a.size), fixture.random_trace.first[1]);
});

test("tallies match the independent Python simulator for every case", () => {
  const traces = { pitch64: m.trace("pitch64").accesses, pitch65: m.trace("pitch65").accesses, random: randomTrace(fixture.random_trace.n, fixture.random_trace.seed) };
  let n = 0;
  for (const c of fixture.cases) {
    const { sim } = m.run(traces[c.trace], { size: c.size, ways: c.ways, block: c.block, policy: c.policy, seed: 1 });
    const t = sim.tally;
    const want = { accesses: c.accesses, hit: c.hits, compulsory: c.compulsory, capacity: c.capacity, conflict: c.conflict };
    assert.deepEqual({ accesses: t.accesses, hit: t.hit, compulsory: t.compulsory, capacity: t.capacity, conflict: t.conflict }, want, JSON.stringify(c));
    n++;
  }
  assert.ok(n > 150);
});

test("address split agrees with BigInt masks", () => {
  for (const cfg of [{ size: 8192, ways: 4, block: 64 }, { size: 1024, ways: 1, block: 32 }, { size: 16384, ways: 0, block: 128 }, { size: 49152, ways: 12, block: 64 }]) {
    const g = m.geometry({ ...cfg, policy: "lru" });
    for (let k = 0; k < 2000; k++) {
      const addr = 0x403b000 + k * 4093 * 17;
      const s = m.split(addr, g);
      const big = BigInt(addr);
      const ob = BigInt(g.offsetBits);
      assert.equal(BigInt(s.offset), big & ((1n << ob) - 1n));
      assert.equal(BigInt(s.set), (big >> ob) % BigInt(g.sets));
      assert.equal(BigInt(s.tag), (big >> ob) / BigInt(g.sets));
    }
  }
});

test("classification invariants", () => {
  const tr = m.trace("pitch64").accesses;
  for (const ways of [1, 2, 4, 8, 0]) {
    const cfg = { size: 8192, ways, block: 64, policy: "lru" };
    const { sim } = m.run(tr, cfg);
    const t = sim.tally;
    assert.equal(t.hit + t.compulsory + t.capacity + t.conflict, t.accesses);
    // Compulsory misses equal the number of distinct blocks, whatever the shape.
    const distinct = new Set(tr.map((a) => Math.floor(a.addr / 64))).size;
    assert.equal(t.compulsory, distinct);
    // A fully associative LRU cache has no conflict misses by definition.
    if (ways === 0) assert.equal(t.conflict, 0);
  }
  // A cache that holds every block misses only compulsorily.
  const { sim } = m.run(tr, { size: 65536, ways: 0, block: 64, policy: "lru" });
  assert.equal(sim.tally.capacity + sim.tally.conflict, 0);
});

test("padding the row pitch removes the conflict misses the text describes", () => {
  const cfg = { size: 8192, ways: 4, block: 64, policy: "lru" };
  const a = m.run(m.trace("pitch64").accesses, cfg).sim.tally;
  const b = m.run(m.trace("pitch65").accesses, cfg).sim.tally;
  assert.ok(a.conflict > 3000, `pitch 64 conflicts ${a.conflict}`);
  assert.equal(b.conflict, 0);
});

test("render produces a figure with disabled controls, and two copies stay distinct", () => {
  const h1 = r.render({});
  const h2 = r.render({ trace: "pitch65" });
  assert.match(h1, /<figure class="c3"/);
  assert.ok(!/<(button|select|input)(?![^>]*disabled)[^>]*>/.test(h1), "every control rendered disabled");
  assert.match(h2, /data-trace="pitch65"/);
  assert.match(h1, /conflict/);
});

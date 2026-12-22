// Checks the index lab against three independent references: the exact
// counts transpose_counts.py recorded by enumerating every warp of the
// 8192 x 8192 launch (optimizing-gpu-kernels-experiments/results), a brute
// force over every warp of a smaller launch written here, and random index
// expressions evaluated and costed in Python with warp_rules.py.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { load } from "./load.mjs";

const m = await load("components/index-lab/model.ts");
const wa = await load("components/warp-access/model.ts");
const fixture = JSON.parse(readFileSync(new URL("./index-lab.fixture.json", import.meta.url), "utf8"));
const recorded = readFileSync(new URL("../../../../content/ml/gpu-programming/optimizing-gpu-kernels-experiments/results/transpose_8192.txt", import.meta.url), "utf8");

const preset = (id) => m.PRESETS.find((p) => p.id === id);
const compiled = (p) => {
  const r = m.compile(p.src);
  assert.ok(r.ok, JSON.stringify(r.errors));
  return r.compiled;
};

/** Requests and per-request counts per line from transpose_8192.txt. */
function recordedCounts() {
  const out = {};
  let name = null;
  for (const line of recorded.split("\n")) {
    const h = line.match(/^== (V\d)/);
    if (h) name = h[1];
    const r = line.match(/^\s+(load|store|smem store|smem load)\s+requests=\s*([\d,]+)\s+\w+=\s*([\d,]+)/);
    if (r && name) (out[name] ??= {})[r[1]] = { requests: Number(r[2].replace(/,/g, "")), units: Number(r[3].replace(/,/g, "")) };
  }
  return out;
}

test("the launch's counts equal the recorded enumeration of every warp", () => {
  const rec = recordedCounts();
  const map = { first: "V1", rows: "V2", tiled: "V3", padded: "V4" };
  for (const [id, v] of Object.entries(map)) {
    const p = preset(id);
    const k = m.costs(compiled(p), p.launch, 8192);
    const r = rec[v];
    assert.equal(k.load.requests, r.load.requests, id);
    assert.equal(k.load.perRequest * k.load.requests, r.load.units, `${id} load`);
    assert.equal(k.store.perRequest * k.store.requests, r.store.units, `${id} store`);
    if (p.src.tile) {
      assert.equal(k.wr.perRequest * k.wr.requests, r["smem store"].units, `${id} smem store`);
      assert.equal(k.rr.perRequest * k.rr.requests, r["smem load"].units, `${id} smem load`);
    }
  }
});

test("the note's counts: 32 vs 4 sectors, a 32-way conflict without padding and none with it", () => {
  const per = (id) => m.costs(compiled(preset(id)), preset(id).launch, 8192);
  assert.equal(per("first").load.perRequest, 32);
  assert.equal(per("first").store.perRequest, 32);
  assert.equal(per("rows").load.perRequest, 4);
  assert.equal(per("rows").store.perRequest, 32);
  assert.equal(per("tiled").rr.perRequest, 32);
  assert.equal(per("tiled").wr.perRequest, 1);
  assert.equal(per("padded").rr.perRequest, 1);
  assert.equal(per("padded").traffic, 2 * 8192 * 8192 * 4);
});

test("sampled costs equal a brute force over every warp of a 256 x 256 launch", () => {
  const n = 256;
  for (const p of m.PRESETS) {
    if (p.id === "first") continue; // needs N to be a multiple of 1024
    const c = compiled(p);
    const [gx, gy] = p.launch.grid(n);
    let ls = 0, ss = 0, ws = 0, rs = 0, req = 0;
    for (let by = 0; by < gy; by++) for (let bx = 0; bx < gx; bx++) for (let w = 0; w < 8; w++) for (const j of p.launch.loop(n)) {
      // Direct arithmetic, not the parsed expressions.
      const load = [], store = [], wr = [], rr = [];
      for (let lane = 0; lane < 32; lane++) {
        const tx = lane, ty = w;
        if (p.src.tile) {
          const width = p.src.tile.width;
          load.push((by * 32 + ty + j) * n + bx * 32 + tx);
          store.push((bx * 32 + ty + j) * n + by * 32 + tx);
          wr.push((ty + j) * width + tx);
          rr.push(tx * width + ty + j);
        } else {
          const col = bx * 32 + tx, row = by * 8 + ty;
          load.push(row * n + col);
          store.push(col * n + row);
        }
      }
      req++;
      ls += wa.globalCost(load).sectors;
      ss += wa.globalCost(store).sectors;
      if (p.src.tile) {
        ws += wa.sharedCost(wr).wavefronts;
        rs += wa.sharedCost(rr).wavefronts;
      }
    }
    const k = m.costs(c, p.launch, n);
    assert.equal(k.load.requests, req, p.id);
    assert.equal(k.load.perRequest, ls / req, p.id);
    assert.equal(k.store.perRequest, ss / req, p.id);
    if (p.src.tile) {
      assert.equal(k.wr.perRequest, ws / req, p.id);
      assert.equal(k.rr.perRequest, rs / req, p.id);
    }
  }
});

test("random expressions match the Python evaluation and warp_rules.py", () => {
  const launch = preset("rows").launch;
  for (const cs of fixture.cases) {
    const f = m.parse(cs.expr);
    const words = [];
    for (let lane = 0; lane < 32; lane++) {
      const t = cs.warp.w * 32 + lane;
      words.push(
        f({ "threadIdx.x": t % 32, "threadIdx.y": Math.floor(t / 32), "blockIdx.x": cs.warp.bx, "blockIdx.y": cs.warp.by, "blockDim.x": 32, "blockDim.y": 8, N: fixture.N, TILE: 32, j: cs.warp.j, row: 0, col: 0 }),
      );
    }
    assert.deepEqual(words, cs.words, cs.expr);
    assert.equal(m.sectors(words).length, cs.sectors, cs.expr);
    assert.equal(m.banks(words).wavefronts, cs.wavefronts, cs.expr);
    // And the figure's own warp enumeration, through col.
    const c = m.compile({ col: cs.expr, row: "0", load: "col", store: "col", tile: { width: 32, wr: "0", wc: "col", rr: "0", rc: "col" } }).compiled;
    const a = m.warpAccess(c, launch, fixture.N, cs.warp);
    assert.deepEqual(a.load, cs.words, cs.expr);
    assert.equal(m.banks(a.rr).wavefronts, cs.wavefronts, cs.expr);
  }
});

test("the parser follows C precedence and integer division, and rejects unknown names", () => {
  const env = { "threadIdx.x": 7, "threadIdx.y": 3, "blockIdx.x": 2, "blockIdx.y": 5, "blockDim.x": 32, "blockDim.y": 8, N: 64, TILE: 32, j: 8, row: 0, col: 0 };
  assert.equal(m.parse("2 + 3 * 4")(env), 14);
  assert.equal(m.parse("(2 + 3) * 4")(env), 20);
  assert.equal(m.parse("N / blockDim.x * 3")(env), 6);
  assert.equal(m.parse("-7 / 2")(env), -3);
  assert.equal(m.parse("threadIdx.x % 4 + blockIdx.y")(env), 8);
  assert.throws(() => m.parse("threadIdx.z"), m.ParseError);
  assert.throws(() => m.parse("row + 1", ["N"]), m.ParseError);
  assert.throws(() => m.parse("3 +"), m.ParseError);
  assert.throws(() => m.parse("(3"), m.ParseError);
});

test("the four kernels transpose; swapping x and y in the store does not", () => {
  for (const p of m.PRESETS) assert.deepEqual(m.check(compiled(p), p.launch, 1024), { ok: true }, p.id);
  const p = preset("rows");
  const swapped = m.compile({ ...p.src, store: "row * N + col" }).compiled;
  const r = m.check(swapped, p.launch, 1024);
  assert.equal(r.ok, false);
  // Writing out of the tile is caught as such.
  const t = preset("tiled");
  const oob = m.compile({ ...t.src, tile: { ...t.src.tile, rc: "threadIdx.y + j + 1" } }).compiled;
  assert.match(m.check(oob, t.launch, 1024).why, /tile index/);
});

test("render returns the finished figure with its controls disabled", async () => {
  const { render } = await load("components/index-lab/render.ts");
  for (const p of m.PRESETS) {
    const html = render({ preset: p.id });
    assert.match(html, new RegExp(`^<figure class="index-lab" data-preset="${p.id}">`));
    const inputs = html.match(/<input [^>]*>/g) ?? [];
    assert.equal(inputs.length, p.src.tile ? 8 : 4);
    assert.ok(inputs.every((i) => i.includes(" disabled")));
    assert.ok(/<select name="preset" disabled>/.test(html));
    assert.equal((html.match(/class="index-lab-svg /g) ?? []).length, (p.src.tile ? 4 : 2) * 2);
    assert.ok(html.includes("Transposes a 1024 × 1024 test matrix correctly."));
  }
});

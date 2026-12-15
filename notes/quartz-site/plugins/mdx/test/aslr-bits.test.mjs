// Checks the ASLR bits figure against the recorded samples themselves: every
// number in data.ts (written by aslr-bits.gen.py in Python) is recomputed here
// in JavaScript from samples_probe_{pie,nopie}.txt.gz, 20,000 runs of probe.c
// each on Linux 6.18. Then the derived bits, groups and leak results are
// checked against the values the note quotes, and the entropy and odds
// functions against their defining properties.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { gunzipSync } from "node:zlib";
import { load } from "./load.mjs";

const m = await load("components/aslr-bits/model.ts");
const r = await load("components/aslr-bits/render.ts");
const { DATA } = await load("components/aslr-bits/data.ts");
const EXP = new URL("../../../../content/systems/security/memory-safety-mitigations-experiments/", import.meta.url);

const samples = (bin) =>
  gunzipSync(readFileSync(new URL(`samples_probe_${bin}.txt.gz`, EXP)))
    .toString("utf8")
    .trim()
    .split("\n")
    .map((line) => line.trim().split(/\s+/).map((h) => BigInt(`0x${h}`)));

const gcd = (a, b) => {
  a = a < 0n ? -a : a;
  b = b < 0n ? -b : b;
  while (b) [a, b] = [b, a % b];
  return a;
};
const pyHex = (v) => (v < 0n ? `-0x${(-v).toString(16)}` : `0x${v.toString(16)}`);
function summary(vals) {
  let g = 0n, lo = vals[0], hi = vals[0];
  for (const v of vals) {
    g = gcd(g, v - vals[0]);
    if (v < lo) lo = v;
    if (v > hi) hi = v;
  }
  return { min: pyHex(lo), max: pyHex(hi), align: Number(g) };
}

for (const bin of m.BINS) {
  test(`${bin}: every precomputed number matches the samples`, () => {
    const rows = samples(bin);
    const b = DATA[bin];
    assert.equal(rows.length, 20000);
    assert.equal(b.n, rows.length);
    for (let j = 0; j < 8; j++) {
      const vals = rows.map((row) => row[j]);
      const ones = Array.from({ length: 48 }, (_, bit) => vals.reduce((n, v) => n + Number((v >> BigInt(bit)) & 1n), 0));
      const want = b.regions[j];
      assert.deepEqual(ones, want.ones, `${bin} ${want.name} ones`);
      assert.deepEqual(summary(vals), { min: want.min, max: want.max, align: want.align }, `${bin} ${want.name}`);
      assert.equal(want.example, pyHex(vals[0]));
      // No address uses bits 48 and up.
      assert.ok(vals.every((v) => v < 1n << 48n));
    }
    for (let a = 0; a < 8; a++) {
      for (let c = a + 1; c < 8; c++) {
        const d = rows.map((row) => row[c] - row[a]);
        const want = b.pairs[`${a}-${c}`];
        assert.equal(new Set(d.map(String)).size, want.distinct, `${bin} ${a}-${c} distinct`);
        assert.deepEqual(summary(d), { min: want.min, max: want.max, align: want.align }, `${bin} ${a}-${c}`);
      }
    }
  });
}

const one = (x) => Math.round(x * 10) / 10;

test("bits of randomization per region are the ones the note quotes", () => {
  const pie = Object.fromEntries(m.regions("pie").map((x) => [x.key, x]));
  const nopie = Object.fromEntries(m.regions("nopie").map((x) => [x.key, x]));
  assert.equal(one(pie.mmap.bits), 28.0);
  assert.equal(one(pie.text.bits), 28.0);
  assert.equal(one(pie.stack.bits), 30.0);
  assert.equal(one(pie.libc.bits), 19.0);
  assert.equal(one(nopie.brk.bits), 18.0);
  assert.equal(nopie.text.bits, 0);
  assert.equal(nopie.text.positions, 1);
  assert.equal(pie.libc.align, 2 << 20);
  assert.equal(pie.mmap.align, 4096);
  assert.equal(pie.stack.align, 16);
  assert.equal(m.alignLabel(pie.libc.align), "2 MiB aligned");
  assert.equal(m.alignLabel(pie.stack.align), "16-byte aligned");
  // Same randomization in both binaries for everything but text and brk.
  for (const k of ["stack", "argv", "mmap", "libc", "vdso", "malloc"]) assert.equal(one(pie[k].bits), one(nopie[k].bits), k);
});

test("constant offsets and what a leak reveals", () => {
  for (const bin of m.BINS) {
    const names = m.regions(bin).map((x) => x.key);
    assert.deepEqual(m.groups(bin).map((g) => g.map((i) => names[i])), [["stack", "argv"], ["mmap", "vdso"]]);
    assert.equal(m.pair(bin, 5, 7).distinct, 2, "libc and the 64 MiB malloc: 2 values");
    const k = (leak) => Object.fromEntries(m.afterLeak(bin, names.indexOf(leak)).map((x, i) => [names[i], x]));
    const mmap = k("mmap");
    assert.equal(mmap.mmap.status, "leaked");
    assert.equal(mmap.vdso.status, "exact");
    assert.equal(mmap.libc.status, "partial");
    assert.equal(mmap.libc.positions, 512);
    assert.equal(one(mmap.malloc.bits), 9.0);
    assert.equal(mmap.stack.status, "independent");
    assert.equal(k("stack").argv.status, "exact");
    assert.equal(k("libc").malloc.positions, 2);
    // Nothing leaked: every region keeps its own bits; non-PIE text needs no leak.
    m.afterLeak(bin, null).forEach((x, i) => assert.equal(x.positions, m.regions(bin)[i].positions));
  }
  const pieText = Object.fromEntries(m.afterLeak("pie", 0).map((x, i) => [m.KEYS[i], x]));
  assert.equal(pieText.brk.status, "partial");
  assert.equal(one(pieText.brk.bits), 18.0);
  assert.equal(m.afterLeak("nopie", null)[0].status, "fixed");
  // A leak never adds uncertainty.
  for (const bin of m.BINS) {
    for (let l = 0; l < 8; l++) m.afterLeak(bin, l).forEach((x, i) => assert.ok(x.positions <= m.regions(bin)[i].positions));
  }
});

test("entropy and guessing odds", () => {
  assert.equal(m.entropy(0), 0);
  assert.equal(m.entropy(1), 0);
  assert.equal(m.entropy(0.5), 1);
  for (let p = 0.01; p < 1; p += 0.01) {
    assert.ok(Math.abs(m.entropy(p) - m.entropy(1 - p)) < 1e-12, "symmetric");
    assert.ok(m.entropy(p) > 0 && m.entropy(p) <= 1);
    if (p < 0.5) assert.ok(m.entropy(p) < m.entropy(p + 0.005), "rises toward 1/2");
  }
  // Each random bit of a uniform region carries about one bit.
  const mmap = m.regions("pie")[4];
  for (let b = 12; b <= 39; b++) assert.ok(m.entropy(mmap.p1[b]) > 0.999, `bit ${b}`);
  const o = m.odds(2 ** 19);
  assert.equal(o.guess, 2 ** -19);
  assert.equal(o.forking, (2 ** 19 + 1) / 2);
  assert.equal(o.fresh, 2 ** 19);
  // The forking average is about 2^(n-1).
  assert.ok(Math.abs(Math.log2(m.odds(2 ** 28).forking) - 27) < 1e-6);
});

test("render produces the whole figure for every preset", () => {
  const presets = [{}, { binary: "nopie" }, { target: "stack" }];
  for (const bin of ["pie", "nopie"]) for (const leak of m.KEYS) presets.push({ binary: bin, leak, target: "libc" });
  for (const props of presets) {
    const html = r.render(props);
    assert.match(html, /^<figure class="asb"/);
    assert.equal((html.match(/<button type="button" class="asb-row"/g) ?? []).length, 8);
    // 8 rows of 48 cells, plus 4 legend cells.
    assert.equal((html.match(/class="asb-b /g) ?? []).length, 8 * 48 + 4);
    for (const tag of html.match(/<(button|select)\b[^>]*>/g)) assert.match(tag, / disabled/, tag);
    for (const part of ["rows", "links"]) assert.ok(html.includes(`data-part="${part}"`));
    assert.ok(html.includes('name="odds"') && html.includes('name="clear"'));
    assert.ok(!html.includes(String.fromCharCode(0x2014)), "no em dash");
  }
  const leak = r.render({ leak: "mmap", target: "libc" });
  assert.match(leak, /name="leak-vdso" data-status="exact"/);
  assert.match(leak, /name="leak-libc" data-status="partial"/);
  assert.match(leak, /9\.0 bits unknown given the leaked anon mmap address, 512 possible places/);
  assert.match(leak, /needs 257 tries on average/);
  assert.match(r.render({}), /19\.0 bits unknown, 524,213 possible places/);
  assert.match(r.render({ binary: "nopie", target: "text" }), /0 bits; it is the same in every run/);
  assert.match(r.render({}), /Same offset in all 20,000 runs: stack local and argv; anon mmap and vDSO\. printf \(libc\) and 64 MiB malloc differ by one of 2 values\./);
});

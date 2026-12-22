// Checks the format bits figure against independent references: every code
// of each format decoded by format-bits.gen.py (E5M2 through NumPy's IEEE
// float16, E4M3 and E2M1 through float32 bit patterns built with struct),
// round-to-nearest-even encodings found there by brute force over all codes,
// the constants published in the FP8 paper and the OCP MX spec, and the
// finished build-time markup.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { load } from "./load.mjs";

const m = await load("components/format-bits/model.ts");
const r = await load("components/format-bits/render.ts");
const fixture = JSON.parse(readFileSync(new URL("./format-bits.fixture.json", import.meta.url), "utf8"));

const ref = (v) => (v === "nan" ? NaN : v === "inf" ? Infinity : v === "-inf" ? -Infinity : v === "-0" ? -0 : v);

for (const id of m.FORMAT_IDS) {
  test(`${id}: every code decodes to the reference value`, () => {
    const f = m.FORMATS[id];
    const values = fixture[id].values;
    assert.equal(values.length, 1 << f.bits);
    values.forEach((v, code) => {
      const got = m.decode(f, code).value;
      assert.ok(Object.is(got, ref(v)) || (Number.isNaN(got) && Number.isNaN(ref(v))), `${id} code ${code}: ${got} vs ${v}`);
    });
  });

  test(`${id}: encoding matches the brute-force nearest code, ties to even`, () => {
    const f = m.FORMATS[id];
    for (const [x, code] of fixture[id].encode) assert.equal(m.encode(f, x).code, code, `${id} encode ${x}`);
  });

  test(`${id}: every finite code round-trips through encode`, () => {
    const f = m.FORMATS[id];
    for (let c = 0; c < 1 << f.bits; c++) {
      const v = m.decode(f, c).value;
      if (Number.isFinite(v)) assert.equal(m.encode(f, v).code, c, `${id} round trip ${c}`);
    }
  });
}

test("published constants: E4M3 max 448, E5M2 max 57344, E2M1 max 6, smallest subnormals", () => {
  const { e4m3, e5m2, e2m1, int8 } = m.FORMATS;
  assert.equal(m.maxFinite(e4m3).value, 448);
  assert.equal(m.maxFinite(e5m2).value, 57344);
  assert.equal(m.maxFinite(e2m1).value, 6);
  assert.equal(m.maxFinite(int8).value, 127);
  assert.equal(m.minPositive(e4m3), 2 ** -9);
  assert.equal(m.minPositive(e5m2), 2 ** -16);
  assert.equal(m.minPositive(e2m1), 0.5);
  // E4M3 gives up infinities: only S.1111.111 is NaN, so it keeps 7 more finite codes per sign than an IEEE layout.
  assert.deepEqual(m.census(e4m3), { zero: 2, subnormal: 14, normal: 238, inf: 0, nan: 2, int: 0 });
  assert.deepEqual(m.census(e5m2), { zero: 2, subnormal: 6, normal: 240, inf: 2, nan: 6, int: 0 });
  assert.deepEqual(m.census(e2m1), { zero: 2, subnormal: 2, normal: 12, inf: 0, nan: 0, int: 0 });
  assert.deepEqual(m.positiveGrid(e2m1).map((g) => g.value), [0, 0.5, 1, 1.5, 2, 3, 4, 6]);
});

test("overflow saturates in E4M3, E2M1 and INT8 and becomes infinity in E5M2", () => {
  const { e4m3, e5m2, e2m1, int8 } = m.FORMATS;
  assert.deepEqual(m.encode(e4m3, 1000), { code: 0x7e, overflow: true });
  assert.deepEqual(m.encode(e2m1, -7), { code: 0xf, overflow: true });
  assert.deepEqual(m.encode(int8, 300), { code: 127, overflow: true });
  assert.deepEqual(m.encode(e5m2, 61440), { code: 0x7c, overflow: true }); // halfway to 2^16 rounds to even: infinity
  assert.deepEqual(m.encode(e5m2, 61439), { code: 0x7b, overflow: false });
});

test("the shared scale multiplies every value and the typed number snaps to the scaled grid", () => {
  const s = { fmt: "e4m3", code: 0, scale: 3, typed: "100" };
  const L = r.lines(s);
  assert.equal(L.max, 448 * 8);
  assert.match(r.roundingHtml(s), /100 rounds to <strong>96<\/strong>/); // 100/8 = 12.5 is halfway between 12 (1.100 × 2^3) and 13 (1.101 × 2^3); the even mantissa wins
});

test("render returns the finished figure with its controls disabled", () => {
  const html = r.render({});
  assert.match(html, /^<figure class="format-bits"/);
  assert.match(html, /0x2A/); // 0.3 rounds to the E4M3 code 0x2A = 0.3125
  assert.match(html, /<strong>0\.3125<\/strong>/);
  const controls = html.match(/<(button|input)\b[^>]*>/g);
  assert.ok(controls.length >= 4 + 8 + 3);
  for (const c of controls) assert.match(c, /\bdisabled\b/);
  assert.equal((html.match(/<svg/g) || []).length, 2); // desktop and phone number lines
  const two = r.render({ format: "e2m1", value: "2.7" });
  assert.match(two, /data-format="e2m1"/);
  assert.match(two, /2\.7 rounds to <strong>3<\/strong>/);
});

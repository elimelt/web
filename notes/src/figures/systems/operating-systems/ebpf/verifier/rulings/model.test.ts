import assert from "node:assert/strict";
import { test } from "node:test";
import { KERNELS, LIMITS, WIDTHS, candidates, indexes, isSafe, key, keys, listing, miss, programs, run, tally, words } from "./model.ts";

// The same limits written a second time, as the C a person would write.
const M = 1n << 64n;
const signed = (x: bigint) => (x >= M / 2n ? x - M : x);
const C: Record<string, (x: bigint) => bigint | null> = {
  none: (x) => x,
  and15: (x) => x & 15n,
  and31: (x) => x & 31n,
  mod16: (x) => x % 16n,
  mod10: (x) => x % 10n,
  div16: (x) => x / 16n,
  shr4: (x) => x >> 4n,
  gt15: (x) => (x > 15n ? null : x),
  gt16: (x) => (x > 16n ? null : x),
  sgt15: (x) => (signed(x) > 15n ? null : x),
  test_double: (x) => ((2n * x) % M > 30n ? null : x),
  sub_self: () => 0n,
};

test("running the recorded instructions gives what the C gives", () => {
  let seed = 88172645463325252n;
  const random = () => ((seed ^= (seed << 13n) % M), (seed ^= seed >> 7n), (seed ^= (seed << 17n) % M));
  for (const { id } of LIMITS)
    for (const w of WIDTHS)
      for (const x of [...candidates(w), ...Array.from({ length: 500 }, () => (w === 1 ? random() % 256n : random() % M))]) {
        const want = C[id](x);
        assert.equal(run(programs[key(w, id)].code, x), want === null ? null : signed(want), `${w}:${id} on ${x}`);
      }
});

test("with registers of 16 bits every value can be tried, and the rulings are the same", () => {
  for (const id of keys) {
    const top = id.startsWith("1") ? 256 : 65536;
    let safe = true;
    for (let v = 0; v < top; v++) {
      const at = run(programs[id].code, BigInt(v), 16);
      if (at !== null && (at < 0n || at > 15n)) safe = false;
    }
    assert.equal(isSafe(id), safe, id);
  }
});

test("no program that can read outside the table was loaded, and some safe ones were refused", () => {
  const safe = keys.filter(isSafe);
  for (const id of keys) for (const k of KERNELS) if (programs[id][k].loads) assert.ok(safe.includes(id), `${id} on ${k}`);
  const refused = (k: "6.18" | "7.4") => safe.filter((id) => !programs[id][k].loads);
  assert.equal(keys.length, 24);
  assert.equal(safe.length, 14);
  assert.equal(refused("6.18").length, 8);
  assert.deepEqual(refused("7.4"), ["1:test_double", "1:sub_self", "8:sub_self"]);
});

test("the counterexamples are the ones the text names", () => {
  assert.equal(miss("1:gt16")!.value, 16n);
  assert.equal(miss("8:test_double")!.value, 1n << 63n);
  assert.ok(miss("8:sgt15")!.index < 0n);
  for (const id of ["8:div16", "8:shr4"]) assert.deepEqual(miss(id), { value: 256n, index: 16n });
});

test("the range of indexes named for a safe program", () => {
  const top: Record<string, bigint> = { mod10: 9n, sub_self: 0n };
  for (const id of keys.filter(isSafe)) assert.deepEqual(indexes(id), [0n, top[id.slice(2)] ?? 15n], id);
});

test("notes are read from the log", () => {
  assert.equal(words("scalar()"), "any number");
  assert.equal(words("scalar(smax=15)"), "at most 15, maybe negative");
  assert.equal(words("scalar(smin=smin32=0,smax=umax=smax32=umax32=15,var_off=(0x0; 0xf))"), "0 to 15");
  assert.equal(words("scalar(smin=smin32=-255,smax=smax32=255)"), "-255 to 255");
  assert.equal(words("scalar(smin=0,smax=umax=0xfffffffffffffff,var_off=(0x0; 0xfffffffffffffff))"), "0 to 2^60 - 1");
  assert.equal(words("scalar(id=1,smin=smin32=0,smax=umax=smax32=umax32=255,var_off=(0x0; 0xff))"), "0 to 255");
  assert.equal(words("7"), "7");
});

test("a kernel loads a program exactly when its note on r1 lies in the table", () => {
  for (const id of keys)
    for (const k of KERNELS) {
      const m = words(programs[id][k].r1).match(/^(-?\d+)(?: to (-?\d+))?$/);
      const proves = !!m && Number(m[1]) >= 0 && Number(m[2] ?? m[1]) <= 15;
      assert.equal(programs[id][k].loads, proves, `${id} on ${k}`);
    }
});

test("listings and tally", () => {
  for (const id of keys) assert.ok(listing(id).length <= 17, id);
  assert.match(listing("1:mod16").find((l) => l.code === "r1 %= 16")!.notes.join("; "), /r1: any number \(6\.18\); r1: 0 to 15 \(7\.4\)/);
  assert.equal(listing("1:mod16").find((l) => l.code === "r5 += r1")!.notes[0], "6.18 stops here");
  assert.equal(listing("1:gt16").find((l) => l.code.startsWith("r0 = *(u8"))!.notes[0], "both kernels stop here");
  const t = tally(new Map([["1:mod16", true], ["1:and15", false], ["1:sub_self", null]]));
  assert.deepEqual(t, { ruled: 2, right: 1, refusedSafe: { "6.18": 2, "7.4": 1 } });
});

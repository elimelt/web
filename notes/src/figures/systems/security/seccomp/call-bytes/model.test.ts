// The recorded bytes against a struct seccomp_data built from the arguments.
import assert from "node:assert/strict";
import { test } from "node:test";
import { bytes, carry, changed, DOORS, next, partsOf, through, valid } from "./model.ts";

const NAME = 0x20000040, HOW = 0x20000100, ARGS = 0x20000200, ADDR = 0x20000400;
const WANT: Record<string, (p: string[]) => [nr: number, arch: number, args: number[]]> = {
  openat: (p) => [257, 0xc000003e, [-100, NAME, +(p[1] === "w")]],
  openat2: () => [437, 0xc000003e, [-100, NAME, HOW, 24]],
  int80: (p) => [5, 0x40000003, [NAME, +(p[1] === "w")]],
  socket: (p) => [41, 0xc000003e, p[0] === "inet" ? [2, 1] : [38, 5]],
  connect: () => [42, 0xc000003e, [3, ADDR, 16]],
  clone: (p) => [56, 0xc000003e, [17 + (p[0] === "user" ? 0x10000000 : 0)]],
  clone3: () => [435, 0xc000003e, [ARGS, 88]],
};

const states = Object.values(DOORS).flatMap((d) => partsOf(d).reduce<string[]>((all, p) => all.flatMap((s) => p.options.map(([id]) => `${s}/${id}`)), [d.id]));

test("every state was recorded, and says what its arguments say", () => {
  assert.equal(states.length, 20);
  for (const s of states) {
    assert.ok(valid(s), s);
    const got = new DataView(Uint8Array.from(bytes(s)).buffer);
    assert.equal(got.byteLength, 64);
    const [d, ...picks] = s.split("/");
    const [nr, arch, args] = WANT[d](picks);
    assert.equal(got.getInt32(0, true), nr, s);
    assert.equal(got.getUint32(4, true), arch, s);
    for (let i = 0; i < 6; i++) assert.equal(got.getBigInt64(16 + 8 * i, true), BigInt(args[i] ?? 0), `${s} argument ${i}`);
    assert.equal(DOORS[d].notes.length, args.length, s);
  }
});

const n = (a: string, b: string) => changed(a, b).filter(Boolean).length;

test("what the text says", () => {
  assert.equal(n("openat/notes/r", "openat/notes/w"), 1);
  assert.equal(n("openat/notes/r", "openat/shadow/r"), 0);
  assert.equal(n("openat2/notes/r", "openat2/notes/w"), 0);
  assert.equal(n("openat2/notes/r", "openat2/shadow/r"), 0);
  assert.equal(n("connect/a", "connect/b"), 0);
  assert.equal(n("socket/inet", "socket/alg"), 2);
  assert.equal(n("clone/plain", "clone/user"), 1);
  assert.equal(n("clone3/plain", "clone3/user"), 0);
});

test("pressing a part goes round, and a tab keeps the rest", () => {
  assert.equal(next("openat/notes/r", 0), "openat/shadow/r");
  assert.equal(next(next("openat/notes/r", 1), 1), "openat/notes/r");
  assert.equal(through("openat/shadow/w", "openat2"), "openat2/shadow/w");
  assert.equal(through("connect/b", "openat"), "openat/notes/r");
  assert.equal(through("clone/user", "clone3"), "clone3/user");
});

test("a tab shows the same change behind another door", () => {
  assert.deepEqual(carry("clone/plain", "clone/user", "clone3"), ["clone3/plain", "clone3/user"]);
  assert.deepEqual(carry("openat/notes/r", "openat/notes/w", "openat2"), ["openat2/notes/r", "openat2/notes/w"]);
  assert.deepEqual(carry("openat/notes/r", "openat/notes/w", "connect"), ["connect/a", "connect/b"]);
  for (const s of states) for (const p of partsOf(DOORS[s.split("/")[0]]).keys()) for (const d of Object.keys(DOORS)) {
    const [a, b] = carry(s, next(s, p), d);
    assert.ok(valid(a) && valid(b) && a !== b, `${s} to ${d}`);
  }
});

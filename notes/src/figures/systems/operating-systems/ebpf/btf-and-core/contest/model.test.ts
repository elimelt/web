import assert from "node:assert/strict";
import { test } from "node:test";
import { CError, structs } from "./c.ts";
import { STATES, essential, play, seconds } from "./model.ts";
import { memoryHtml } from "./render.ts";
// Written by btf-and-core-experiments/contest.sh: gcc laid out and filled each
// struct, libbpf 1.7 patched both programs for it, and Linux 6.18 ran them.
import played from "./played.json" with { type: "json" };

test("both programs do on 500 random kernels what libbpf and Linux did", () => {
  let refused = 0;
  let wrong = 0;
  for (const c of played) {
    const plain = play(c.source, BigInt(c.perTick), "plain");
    const careful = play(c.source, BigInt(c.perTick), "careful");
    assert.equal(plain.size, c.size, c.source);
    assert.deepEqual(plain.loads ? [plain.hole!.offset, String(plain.value)] : null, c.plain, c.source);
    const h = careful.hole;
    assert.deepEqual(careful.loads ? [h!.offset, h!.size, h!.left, Number(h!.signed), h!.right, h!.right, String(careful.value)] : null, c.careful, c.source);
    if (!plain.loads) refused++;
    else if (plain.cause === "width" || plain.cause === "bits") wrong++;
    // Asking for the width leaves only faults that are the kernel's own, or in the meaning.
    if (careful.loads) assert.ok(["right", "unit", "overflow"].includes(careful.cause), `${careful.cause}: ${c.source}`);
  }
  assert.ok(played.length > 500 && refused > 80 && wrong > 100, `${played.length} ${refused} ${wrong}`);
});

test("each named state ends as the text says", () => {
  const ends = Object.fromEntries(Object.entries(STATES).map(([k, s]) => [k, play(s.source, BigInt(s.perTick), s.program).cause]));
  assert.deepEqual(ends, {
    start: "right", rename: "no-field", inner: "no-field", anonymous: "right", narrow: "width", lucky: "lucky", bits: "bits", unit: "unit",
    "careful narrow": "right", "careful bits": "right", "careful unit": "unit",
  });
});

test("libbpf's own rules for names", () => {
  assert.deepEqual(["task", "task___old", "task___", "___task", "a__b", "a___b___c"].map(essential), ["task", "task", "task___", "___task", "a__b", "a___b"]);
  const of = (s: string) => play(s, 1n, "plain").cause;
  assert.equal(of("struct job { unsigned long utime; };"), "no-struct");
  assert.equal(of(""), "no-struct");
  assert.equal(of("struct task { };"), "no-field");
  assert.equal(of("struct task { struct times { u64 utime; } t; };"), "no-field");
  assert.equal(of("typedef u64 ticks_t; struct task { ticks_t utime; };"), "right");
  assert.equal(of("struct task { unsigned long *utime; };"), "no-match");
  assert.equal(of("struct task { unsigned char utime; };"), "width");
  assert.equal(play("struct task { unsigned char utime; };", 1n, "careful").cause, "overflow");
});

test("text that isn't a struct is refused with a reason, however long", () => {
  for (const bad of ["struct task {", "struct task { int }", "struct task { foo x; };", "struct task { int a; int a; };", "struct task { int a", "struct", "}", "hello", "struct task { int x[99999999]; };", "struct task { struct task t; };", "int x;", "struct task { int a : 40; };", "struct task { void v; };", "struct task { int a; };".repeat(2), "struct task { char \u{1F600}; };", "struct a {".repeat(50), "x".repeat(50_000), "struct task { long short x; };", "struct task { int (*f)(void); };"])
    assert.throws(() => structs(bad), CError, bad.slice(0, 60));
  assert.throws(() => play("struct task { int a; }; struct task___b { int a; };", 1n, "plain"), CError);
  assert.throws(() => play("struct task { int a[5000]; unsigned long utime; };", 1n, "plain"), CError);
});

test("ticks are printed as seconds", () => {
  assert.deepEqual([2500n, 40001n, 7n, 2n ** 64n - 250n, 10_000_000_000n].map(seconds), ["10", "160", "0", "-1", "40,000,000"]);
});

test("the prepared kernels were all played for real", () => {
  const seen = new Set(played.map((c) => c.source));
  for (const [name, s] of Object.entries(STATES)) assert.ok(seen.has(s.source), name);
});

test("in a shared byte only the digit that belongs to utime is tinted", () => {
  const s = STATES.bits;
  const html = memoryHtml(play(s.source, 1n, "plain"));
  assert.match(html, /cc-part[^>]*style="--from:0%;--to:50%">41</);
});

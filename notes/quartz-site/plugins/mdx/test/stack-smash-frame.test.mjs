// Checks the stack-smash-frame model against outcomes recorded from a real
// gcc-compiled program (four builds over -fstack-protector-strong and
// -z execstack; see memory-safety-mitigations-experiments/stack-smash-frame/).
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { load } from "./load.mjs";

const m = await load("components/stack-smash-frame/model.ts");
const { render } = await load("components/stack-smash-frame/render.ts");
const fx = JSON.parse(readFileSync(new URL("./stack-smash-frame.fixture.json", import.meta.url), "utf8"));

// Rebuild each recorded payload's byte string from its spec, exactly as run.py did.
function paylFromSpec(spec) {
  const bytes = [];
  if (spec.shellcode) bytes.push(...m.SHELLCODE);
  while (bytes.length < spec.fill) bytes.push(0x90);
  if (spec.ret) for (let i = 0; i < spec.ret.length; i += 2) bytes.push(parseInt(spec.ret.slice(i, i + 2), 16));
  return bytes;
}

// Map a recorded payload's bytes onto the model's Payload (fill + symbolic target).
function toPayload(spec, bytes) {
  if (bytes.length <= m.RET_START) return { fill: bytes, target: "none" };
  const fill = bytes.slice(0, m.RET_START);
  const retBytes = bytes.slice(m.RET_START, m.RET_END);
  let target = "junk";
  if (spec.shellcode) target = "stack"; // return points at the buffer
  else if (spec.ret && retBytes.every((b) => b === 0x41)) target = "junk";
  else target = "win"; // ret2win address
  return { fill, target };
}

test("the frame layout matches the recorded program", () => {
  assert.equal(m.FRAME.buffer, fx.frame.buffer);
  assert.equal(m.CANARY_START, fx.frame.buffer + fx.frame.pad);
  assert.equal(m.RET_START, 40);
  assert.deepEqual(m.SHELLCODE.map((b) => b.toString(16).padStart(2, "0")).join(""), fx.shellcode);
});

test("every recorded payload and mitigation combination matches", () => {
  for (const c of fx.cases) {
    const bytes = paylFromSpec(c.spec);
    assert.equal(bytes.length, c.len, `${c.name} length`);
    const payload = toPayload(c.spec, bytes);
    for (const [key, expected] of Object.entries(c.outcomes)) {
      const [, canary, nx] = key.match(/canary=(\w+),nx=(\w+)/);
      const v = m.evaluate(payload, { canary: canary === "True", nx: nx === "True", shadowStack: false, aslr: false });
      assert.equal(v.outcome, expected, `${c.name} ${key}`);
    }
  }
});

test("reaching the return address requires crossing the canary", () => {
  // Any payload whose write reaches the return address also wrote the canary, so
  // with the canary on it aborts before ret, whatever the target.
  for (const target of ["junk", "win", "stack"]) {
    const v = m.evaluate({ fill: [], target }, { canary: true, nx: true, shadowStack: false, aslr: false });
    assert.equal(v.outcome, "canary_abort", target);
  }
});

test("a shadow stack catches every overwrite of the return address", () => {
  for (const target of ["junk", "win", "stack"]) {
    const v = m.evaluate({ fill: [], target }, { canary: false, nx: false, shadowStack: true, aslr: false });
    assert.equal(v.outcome, "shadow_abort", target);
  }
  // It does not fire when the return address is untouched.
  assert.equal(m.evaluate({ fill: new Array(24).fill(1), target: "none" }, { canary: false, nx: true, shadowStack: true, aslr: false }).outcome, "returned");
});

test("NX stops a jump to the stack but not a return to existing code", () => {
  const nx = { canary: false, nx: true, shadowStack: false, aslr: false };
  assert.equal(m.evaluate({ fill: m.SHELLCODE, target: "stack" }, nx).outcome, "crash_segv");
  assert.equal(m.evaluate({ fill: [], target: "win" }, nx).outcome, "ran_payload_code");
});

test("ASLR defeats a hard-coded stack address but not a non-PIE code address", () => {
  const aslr = { canary: false, nx: false, shadowStack: false, aslr: true };
  assert.equal(m.evaluate({ fill: m.SHELLCODE, target: "stack" }, aslr).outcome, "crash_segv");
  assert.equal(m.evaluate({ fill: [], target: "win" }, aslr).outcome, "ran_payload_code");
});

test("the write reach and the region map track the byte offsets", () => {
  assert.equal(m.regionAt(0), "buffer");
  assert.equal(m.regionAt(24), "canary");
  assert.equal(m.regionAt(40), "ret");
  assert.equal(m.regionAt(48), "caller");
  assert.equal(m.evaluate({ fill: new Array(10).fill(1), target: "none" }, m.DEFAULT_MIT).reach, 10);
  assert.equal(m.evaluate({ fill: [], target: "junk" }, m.DEFAULT_MIT).reach, m.RET_END);
});

test("hex and text payloads parse to the same bytes", () => {
  assert.deepEqual(m.parse("AB", "text"), [0x41, 0x42]);
  assert.deepEqual(m.parse("41 42 90", "hex"), [0x41, 0x42, 0x90]);
  assert.deepEqual(m.parse("deadbeef", "hex"), [0xde, 0xad, 0xbe, 0xef]);
});

test("render returns the finished figure with its controls disabled", () => {
  const html = render({ caption: "x" });
  assert.match(html, /<figure class="stack-smash-frame">/);
  assert.ok(!/<(button|input|select|textarea)(?![^>]*disabled)[^>]*>/.test(html), "controls start disabled");
  // One frame drawn twice: the desktop layout and the phone layout, which CSS
  // toggles; only the desktop copy is announced.
  assert.equal((html.match(/<svg/g) || []).length, 2);
  assert.match(html, /<svg class="ssf-svg ssf-wide"[^>]*role="img"/);
  assert.match(html, /<svg class="ssf-svg ssf-narrow"[^>]*aria-hidden="true"/);
  assert.match(html, /canary/i);
});

test("phone layout keeps every label inside its narrower viewBox", async () => {
  const r = await load("components/stack-smash-frame/render.ts");
  const html = r.render({});
  const narrow = html.match(/<svg class="ssf-svg ssf-narrow" viewBox="0 0 (\d+) [\d.]+"[^>]*>([\s\S]*?)<\/svg>/);
  assert.ok(narrow, "phone svg present");
  const w = Number(narrow[1]);
  assert.ok(w <= 320, "phone viewBox about as wide as a phone's column");
  // Left labels end-anchored at colx - 8 need room for "return address" (about 76 units at 11px).
  assert.ok(r.PHONE.colx - 8 >= 76);
  // "wrote 48 bytes" (about 70 units at 10px) starts 6 units right of the grid.
  assert.ok(r.PHONE.colx + r.PHONE.colw + 6 + 70 <= w + 2);
});

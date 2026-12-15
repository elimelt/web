// Checks the trap-and-emulate model against a separate interpreter written
// here from the architectural rules (Intel SDM descriptions of CLI, STI,
// PUSHF and POPF at CPL > IOPL; the Xen PV save/restore code; VT-x running
// the guest's own RFLAGS), on the figure's sequence, on variants, and on
// random sequences made of the same save/disable/enable/restore pieces.
import assert from "node:assert/strict";
import { test } from "node:test";
import { load } from "./load.mjs";

const m = await load("components/trap-emulate/model.ts");
const r = await load("components/trap-emulate/render.ts");

const IF = 0x200;
const word = (f) => 2 + f * IF;
const bitOf = (w) => (w & IF ? 1 : 0);

// The reference: one machine state per strategy, plus a bare-metal machine
// that defines what the guest kernel intends.
function reference(strategy, ops) {
  const bare = { IF: 1, eax: 0, st: [] };
  const vm = { vIF: 1, hwIF: 1, eax: 0, st: [], traps: 0, blocks: 0, mask: 0, ah: 0 };
  const rows = [{ intent: 1, vIF: 1, hwIF: 1, traps: 0, blocks: 0 }];
  ops.forEach((op, i) => {
    switch (op) {
      case "pushf": bare.st.push(word(bare.IF)); break;
      case "pop": bare.eax = bare.st.pop(); break;
      case "push": bare.st.push(bare.eax); break;
      case "popf": bare.IF = bitOf(bare.st.pop()); break;
      case "cli": bare.IF = 0; break;
      case "sti": bare.IF = 1; break;
    }
    let pushed;
    if (strategy === "trap") {
      // CPL 1, IOPL 0. cli/sti: #GP, VMM emulates. pushf: real flags. popf: IF not modified, no exception.
      if (op === "cli" || op === "sti") { vm.traps++; vm.vIF = op === "sti" ? 1 : 0; }
      if (op === "pushf") { pushed = word(vm.hwIF); vm.st.push(pushed); }
      if (op === "pop") vm.eax = vm.st.pop();
      if (op === "push") vm.st.push(vm.eax);
      if (op === "popf") vm.st.pop();
    } else if (strategy === "bt") {
      if (i === 0) vm.blocks = 1;
      if (op === "cli" || op === "sti") vm.vIF = op === "sti" ? 1 : 0;
      if (op === "pushf") { pushed = word(vm.vIF); vm.st.push(pushed); }
      if (op === "pop") vm.eax = vm.st.pop();
      if (op === "push") vm.st.push(vm.eax);
      if (op === "popf") vm.vIF = bitOf(vm.st.pop());
    } else if (strategy === "pv") {
      // xen_save_fl: IF set iff mask clear; irq_disable/enable: mask = 1/0; restore_fl: mask = !(eax & IF).
      if (op === "pushf") vm.ah = vm.mask === 0 ? 1 : 0;
      if (op === "pop") vm.eax = vm.ah ? IF : 0;
      if (op === "cli") vm.mask = 1;
      if (op === "sti") vm.mask = 0;
      if (op === "popf") vm.mask = vm.eax & IF ? 0 : 1;
      vm.vIF = 1 - vm.mask;
    } else {
      // VT-x: the guest's RFLAGS is the hardware IF in non-root mode; nothing exits.
      if (op === "cli" || op === "sti") vm.hwIF = op === "sti" ? 1 : 0;
      if (op === "pushf") { pushed = word(vm.hwIF); vm.st.push(pushed); }
      if (op === "pop") vm.eax = vm.st.pop();
      if (op === "push") vm.st.push(vm.eax);
      if (op === "popf") vm.hwIF = bitOf(vm.st.pop());
      vm.vIF = vm.hwIF;
    }
    rows.push({ intent: bare.IF, vIF: vm.vIF, hwIF: vm.hwIF, traps: vm.traps, blocks: vm.blocks, pushed });
  });
  return rows;
}

const seq = (ops) => ops.map((op) => m.I[op]);
const MAIN = ["pushf", "pop", "cli", "mov", "push", "popf"];
const pick = (s) => ({ intent: s.intent, vIF: s.vIF, hwIF: s.hwIF, traps: s.traps, blocks: s.blocks });

test("the figure's sequence is local_irq_save, a store, local_irq_restore", () => {
  assert.deepEqual(m.SEQUENCE.map((x) => x.op), MAIN);
  assert.deepEqual(m.SEQUENCE.map((x) => x.text), ["pushf", "pop eax", "cli", "mov [shared], ebx", "push eax", "popf"]);
});

test("every strategy matches the reference interpreter at every step of the sequence", () => {
  for (const s of m.STRATEGIES) {
    const got = m.run(s).map(pick);
    const want = reference(s, MAIN).map(({ pushed, ...x }) => x);
    assert.deepEqual(got, want, s);
  }
});

test("trap-and-emulate loses the restore: final vIF 0 against intent 1, after exactly one trap", () => {
  const t = m.run("trap");
  const last = t[t.length - 1];
  assert.equal(last.intent, 1);
  assert.equal(last.vIF, 0);
  assert.equal(last.hwIF, 1);
  assert.equal(last.traps, 1);
  assert.deepEqual(t.map((x) => x.trapped), [false, false, false, true, false, false, false]);
  assert.equal(last.key, "trap:popf:lost");
  assert.equal(last.popped, 0x202);
  // The hole opens only at popf.
  assert.deepEqual(t.map((x) => x.vIF === x.intent), [true, true, true, true, true, true, false]);
});

test("binary translation, paravirtualization and VT-x track the intent at every step with no traps", () => {
  for (const s of ["bt", "pv", "vtx"]) {
    for (const x of m.run(s)) {
      assert.equal(x.vIF, x.intent, `${s} step ${x.index}`);
      assert.equal(x.traps, 0, `${s} step ${x.index}`);
      assert.equal(x.trapped, false);
    }
  }
  const bt = m.run("bt");
  assert.equal(bt[bt.length - 1].blocks, 1);
  assert.deepEqual(bt.map((x) => x.translatedNow), [false, true, false, false, false, false, false]);
  assert.ok(m.run("bt").every((x) => x.hwIF === 1));
  assert.ok(m.run("pv").every((x) => x.hwIF === 1));
  // Under VT-x the hardware IF is the guest's RFLAGS.IF, so it follows the guest.
  assert.deepEqual(m.run("vtx").map((x) => x.hwIF), [1, 1, 1, 0, 0, 0, 1]);
  assert.deepEqual(m.run("pv").map((x) => x.mask), [0, 0, 0, 1, 1, 1, 0]);
});

test("pushf after cli under trap-and-emulate pushes the real IF = 1, and the others push 0", () => {
  const ops = ["cli", "pushf", "pop", "mov", "push", "popf"];
  const t = m.run("trap", ops.length, seq(ops));
  assert.equal(t[2].pushed, 0x202);
  assert.equal(t[2].intent, 0);
  assert.equal(t[2].key, "trap:pushf:leak");
  assert.equal(r.isHole(t[2]), true);
  const ref = reference("trap", ops);
  assert.equal(ref[2].pushed, 0x202);
  for (const s of ["bt", "vtx"]) assert.equal(m.run(s, ops.length, seq(ops))[2].pushed, 0x002, s);
  // pv keeps the saved state in eax: IF clear.
  assert.equal(m.run("pv", ops.length, seq(ops))[3].eax, 0);
  // The guest restores a 1 it should never have seen; popf ignores it, so vIF stays 0 by accident.
  const last = t[t.length - 1];
  assert.equal(last.intent, 0);
  assert.equal(last.vIF, 0);
});

test("sti traps under trap-and-emulate and nowhere else", () => {
  const ops = ["cli", "pushf", "pop", "sti", "mov", "push", "popf"];
  for (const s of m.STRATEGIES) {
    const got = m.run(s, ops.length, seq(ops));
    assert.deepEqual(got.map(pick), reference(s, ops).map(({ pushed, ...x }) => x), s);
    assert.equal(got[got.length - 1].traps, s === "trap" ? 2 : 0, s);
  }
});

test("random save/disable/enable/restore sequences match the reference under every strategy", () => {
  let seed = 12345;
  const rnd = () => ((seed = (seed * 1103515245 + 12345) >>> 0) / 2 ** 32);
  for (let trial = 0; trial < 400; trial++) {
    const ops = [];
    let saved = false;
    const len = 1 + Math.floor(rnd() * 8);
    for (let k = 0; k < len; k++) {
      const c = rnd();
      if (c < 0.25) { ops.push("pushf", "pop"); saved = true; }
      else if (c < 0.45 && saved) ops.push("push", "popf");
      else if (c < 0.65) ops.push("cli");
      else if (c < 0.85) ops.push("sti");
      else ops.push("mov");
    }
    for (const s of m.STRATEGIES) {
      const got = m.run(s, ops.length, seq(ops));
      const want = reference(s, ops);
      assert.deepEqual(got.map(pick), want.map(({ pushed, ...x }) => x), `${s}: ${ops.join(" ")}`);
      got.forEach((x, i) => { if (want[i].pushed !== undefined) assert.equal(x.pushed, want[i].pushed, `${s} pushf at ${i}`); });
      if (s !== "trap") assert.ok(got.every((x) => x.vIF === x.intent), `${s}: ${ops.join(" ")}`);
    }
  }
});

test("run stops after the requested number of steps, and pv rejects code it cannot replace", () => {
  assert.equal(m.run("trap", 3).length, 4);
  assert.equal(m.run("trap", 0).length, 1);
  assert.throws(() => m.run("pv", 2, seq(["pushf", "cli"])));
  assert.throws(() => m.run("pv", 1, seq(["popf"])));
});

test("every step under every strategy has a status sentence and a replacement", () => {
  const ops = ["cli", "pushf", "pop", "sti", "mov", "push", "popf", "pushf", "pop", "push", "popf"];
  for (const s of m.STRATEGIES) {
    for (const x of [...m.run(s), ...m.run(s, ops.length, seq(ops))]) {
      const text = r.say(x);
      assert.ok(text.length > 20, `${s} ${x.key}`);
      assert.doesNotMatch(text, /—|!/);
    }
    for (const op of Object.keys(m.I)) assert.ok(m.runsAs(s, op).lines.length > 0);
  }
  assert.match(r.say(m.run("trap").at(-1)), /no further timer interrupt/);
});

test("render shows the final state with disabled controls, deterministically", () => {
  for (const s of m.STRATEGIES) {
    const html = r.render({ preset: s });
    assert.equal(html, r.render({ preset: s }));
    assert.match(html, new RegExp(`data-preset="${s}"`));
    for (const name of ["reset", "back", "step"]) assert.match(html, new RegExp(`name="${name}" disabled`));
    assert.equal((html.match(/data-strategy="\w+" aria-pressed="(true|false)"[^>]*disabled/g) || []).length, 4);
    assert.match(html, new RegExp(`data-strategy="${s}" aria-pressed="true"`));
    assert.match(html, /Simulation of the instruction semantics; not a running VMM\./);
    assert.match(html, /aria-current="step"><span class="te-n">6</);
    assert.doesNotMatch(html, /te-todo/);
    assert.doesNotMatch(html, /—/);
  }
  const trap = r.render();
  assert.match(trap, /data-preset="trap"/);
  assert.match(trap, /te-cell te-bad/);
  assert.match(trap, /data-hole="true"/);
  assert.equal((trap.match(/class="te-trap">trap</g) || []).length, 1);
  for (const s of ["bt", "pv", "vtx"]) assert.doesNotMatch(r.render({ preset: s }), /te-bad|data-hole="true"/);
  assert.match(r.render({ preset: "bt" }), /Blocks translated/);
  assert.match(r.render({ preset: "pv" }), /vcpu_info\.upcall_mask/);
  assert.match(r.render({ preset: "nope" }), /data-preset="trap"/);
  assert.match(r.render({ caption: "A <b>" }), /<figcaption>A &lt;b&gt;<\/figcaption>/);
  assert.doesNotMatch(r.render(), /<figcaption>/);
});

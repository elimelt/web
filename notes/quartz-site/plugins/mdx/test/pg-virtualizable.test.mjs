// Checks the virtualizability figure's interpreter against the independent
// Python interpreter in pg-virtualizable.gen.py (every step of 100 random
// guest programs under random trap choices, and the sensitivity it derives by
// exhaustive search), then checks Theorem 1 by brute force: over all 2^11
// trap assignments and a corpus of random programs, the VMM run matches the
// native run for every program exactly when every sensitive instruction traps.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { load } from "./load.mjs";

const m = await load("components/pg-virtualizable/model.ts");
const { render } = await load("components/pg-virtualizable/render.ts");
const here = path.dirname(fileURLToPath(import.meta.url));
const fixture = JSON.parse(readFileSync(path.join(here, "pg-virtualizable.fixture.json"), "utf8"));
const enc = (s) => [...m.CONFIG_FIELDS, "eax"].map((k) => s[k]).join(",") + "|" + s.stack.join(",");

test("derived sensitivity matches the exhaustive Python derivation and Robin and Irvine's x86 list", () => {
  for (const o of m.OPS) assert.deepEqual(m.SENSITIVITY[o.name], fixture.sensitivity[o.name], o.name);
  // Sensitive but unprivileged on x86 (IOPL 0): popf, pushf, smsw, sgdt.
  assert.deepEqual(m.offending(m.x86Traps()), ["popf", "pushf", "smsw", "sgdt"]);
  assert.equal(m.isSensitive("mov"), false);
});

test("every step matches the Python interpreter", () => {
  for (const c of fixture.cases) {
    const r = m.run(c.program, c.traps);
    assert.equal(r.steps.length, c.steps.length);
    r.steps.forEach((s, i) => {
      const [native, guest, real, trapped] = c.steps[i];
      const where = `${JSON.stringify(c.program.map((p) => p.op))} step ${i}`;
      assert.equal(enc(s.native), native, where);
      assert.equal(enc(s.guest), guest, where);
      assert.equal(enc(s.real), real, where);
      assert.equal(s.trapped, trapped === 1, where);
    });
  }
});

function corpus(n, seed) {
  let x = seed;
  const rand = () => ((x = (x * 1103515245 + 12345) >>> 0), x / 2 ** 32);
  const out = [m.GUEST];
  for (let k = 0; k < n; k++) {
    const len = 4 + Math.floor(rand() * 12);
    out.push(
      Array.from({ length: len }, () => {
        const op = m.OPS[Math.floor(rand() * m.OPS.length)].name;
        return op === "mov" ? { op, arg: [0, 1, 0x41, 0x2000][Math.floor(rand() * 4)] } : { op };
      }),
    );
  }
  return out;
}

test("Theorem 1 by brute force: equivalent on every program iff sensitive is a subset of trapping", () => {
  const programs = corpus(150, 7);
  const names = m.OPS.map((o) => o.name);
  for (let mask = 0; mask < 1 << names.length; mask++) {
    const traps = Object.fromEntries(names.map((n, i) => [n, ((mask >> i) & 1) === 1]));
    const subset = m.offending(traps).length === 0;
    const allEqual = programs.every((p) => m.equivalent(m.run(p, traps)));
    assert.equal(allEqual, subset, JSON.stringify(traps));
    // The guest kernel in the figure alone exposes every offending instruction.
    assert.equal(m.equivalent(m.run(m.GUEST, traps)), subset);
  }
});

test("with every instruction trapping, the guest's view equals bare metal and the host keeps its state", () => {
  const all = Object.fromEntries(m.OPS.map((o) => [o.name, true]));
  const r = m.run(m.GUEST, all);
  assert.equal(r.traps, m.GUEST.length);
  for (const s of r.steps) {
    assert.deepEqual(s.diverged, []);
    assert.deepEqual(s.escaped, []);
  }
});

test("x86's choices: the first divergence is sgdt, and the final popf leaves the virtual IF clear", () => {
  const r = m.run(m.GUEST, m.x86Traps());
  assert.equal(m.GUEST[r.firstDivergence].op, "sgdt");
  const last = r.steps[13];
  assert.equal(last.native.IF, 1);
  assert.equal(last.guest.IF, 0);
});

test("render returns the finished figure with its controls disabled", () => {
  const html = render();
  assert.match(html, /<figure class="pg-virtualizable"/);
  const boxes = html.match(/<input type="checkbox"[^>]*>/g);
  assert.equal(boxes.length, m.OPS.length);
  for (const b of boxes) assert.match(b, /disabled/);
  assert.match(html, /<button type="button" name="x86" disabled>/);
  assert.equal((html.match(/<tr class="[^"]*pg-virtualizable-bad/g) ?? []).length > 0, true);
  assert.match(html, /Not virtualizable/);
  assert.equal((html.match(/data-op=/g) ?? []).length, m.OPS.length);
});

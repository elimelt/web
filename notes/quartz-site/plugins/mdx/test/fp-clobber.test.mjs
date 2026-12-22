// Checks the floating point clobber emulator against the closed form of the
// failure, by brute force over every interrupt position and all eight
// combinations of the three changes: the buffer is corrupted iff all three
// changes are on and the interrupt lands inside the loop (after the zero
// load, before the last store completes); the corrupt bytes are exactly
// those from the interrupted store to the end; and each store writes the
// copy's last 8-byte load. Also checks the build-time markup.
import assert from "node:assert/strict";
import { test } from "node:test";
import { load } from "./load.mjs";

const m = await load("components/fp-clobber/model.ts");
const r = await load("components/fp-clobber/render.ts");

const combos = [];
for (let k = 0; k < 8; k++) combos.push({ fpu: !!(k & 1), noSave: !!(k & 2), copy: !!(k & 4) });

test("corruption occurs exactly when all three changes meet an interrupt inside the loop", () => {
  let corruptRuns = 0;
  for (const sw of combos) {
    const n = 64 / (sw.fpu ? 8 : 4);
    for (const p of [null, ...Array.from({ length: n + 2 }, (_, i) => i)]) {
      const res = m.run(sw, p);
      assert.equal(res.stores, n);
      const inside = p !== null && p >= 1 && p <= n;
      const expect = sw.fpu && sw.noSave && sw.copy && inside;
      if (!expect) {
        assert.deepEqual(res.corrupt, [], JSON.stringify({ sw, p }));
        assert.ok(res.buf.every((b) => b === 0));
        continue;
      }
      corruptRuns++;
      // Closed form: bytes 8(p-1) .. 63 hold the last 8 bytes of the source, repeated.
      const from = 8 * (p - 1);
      const last = m.SRC.slice(m.SRC.length - 8);
      for (let i = 0; i < 64; i++) {
        if (i < from) assert.equal(res.buf[i], 0, `byte ${i} p=${p}`);
        else assert.equal(res.buf[i], last[(i - from) % 8], `byte ${i} p=${p}`);
      }
      // The last-load bytes contain no zero, so the corrupt set is exactly that range.
      assert.ok(last.every((b) => b !== 0));
      assert.deepEqual(res.corrupt, Array.from({ length: 64 - from }, (_, i) => from + i));
    }
  }
  assert.equal(corruptRuns, 8);
});

test("the registers follow the interrupt path", () => {
  const res = m.run({ fpu: true, noSave: true, copy: true }, 4);
  const exit = res.trace.find((e) => e.phase === "exit");
  assert.deepEqual(exit.f0, m.SRC.slice(24, 32));
  const saved = m.run({ fpu: true, noSave: false, copy: true }, 4);
  assert.deepEqual(saved.trace.find((e) => e.phase === "exit").f0, [0, 0, 0, 0, 0, 0, 0, 0]);
  // Integer registers are always restored.
  const int = m.run({ fpu: false, noSave: true, copy: true }, 4);
  assert.deepEqual(int.trace.find((e) => e.phase === "exit").eax, [0, 0, 0, 0]);
  // Every store of the loop ran exactly once.
  for (const sw of combos) for (const p of [null, 0, 1, 3, 9]) {
    const res = m.run(sw, p);
    const writes = res.trace.filter((e) => e.wrote !== undefined).map((e) => e.wrote);
    assert.deepEqual(writes, Array.from({ length: res.stores }, (_, i) => i * res.width));
  }
});

test("render returns the finished figure with controls disabled", () => {
  const html = r.render();
  assert.match(html, /^<figure class="fp-clobber">/);
  assert.match(html, /40 of 64 bytes are not zero/);
  const controls = html.match(/<(button|input)\b[^>]*>/g);
  assert.equal(controls.length, 4);
  for (const c of controls) assert.match(c, /\bdisabled\b/);
  // Both buffer layouts, each with one tick per store plus the end.
  assert.equal((html.match(/class="fpc-tick/g) ?? []).length, 2 * 9);
  assert.equal((html.match(/class="fpc-cell fpc-bad"/g) ?? []).length, 2 * 40);
});

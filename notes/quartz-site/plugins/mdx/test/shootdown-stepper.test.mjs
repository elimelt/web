// Checks the TLB shootdown stepper's model against an independent reference:
// shootdown_reference.py beside the note (tlb-experiments/), a per-CPU state
// machine written separately from the kernel's rules, which wrote the fixture
// for all 27 starting states. Also checks the safety property the protocol
// exists for and the rendered markup.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { load } from "./load.mjs";

const fixture = JSON.parse(readFileSync(new URL("./shootdown-stepper.fixture.json", import.meta.url)));
const m = await load("components/shootdown-stepper/model.ts");
const r = await load("components/shootdown-stepper/render.ts");

const snap = (c) => ({ loaded: c.loaded, tlb: c.tlb.map((e) => `${e.mm}${e.page}`).sort(), gen: c.gen });

test("every frame matches the reference for all 27 starting states", () => {
  assert.equal(fixture.cases.length, 27);
  for (const c of fixture.cases) {
    const frames = m.build(c.remotes);
    assert.equal(frames.length, c.frames.length, `${c.remotes} frame count`);
    frames.forEach((f, i) => {
      const want = c.frames[i];
      assert.deepEqual(f.cpus.map(snap), want.cpus, `${c.remotes} frame ${i}`);
      assert.equal(f.ipis, want.ipis, `${c.remotes} frame ${i} ipis`);
      assert.equal(f.deferred, want.deferred, `${c.remotes} frame ${i} deferred`);
      assert.deepEqual(m.staleUsable(f), want.usable_stale, `${c.remotes} frame ${i} usable stale`);
    });
  }
});

test("the frame is freed only when no running CPU can use the stale entry", () => {
  for (const c of fixture.cases) {
    const frames = m.build(c.remotes);
    for (const f of frames) if (f.frame === "free") assert.deepEqual(m.staleUsable(f), []);
    const last = frames[frames.length - 1];
    for (const cpu of last.cpus) assert.ok(!cpu.tlb.some((e) => e.mm === "P" && e.page === "X"));
    // IPIs go to exactly the CPUs that run P; one IPI per such CPU.
    assert.equal(last.ipis, c.remotes.filter((x) => x === "P").length);
    assert.equal(frames.length, 6 + last.deferred);
  }
});

test("Q's entries survive the switch back to P (PCID tagging)", () => {
  const frames = m.build(["Q", "Q", "Q"]);
  const last = frames[frames.length - 1];
  for (let i = 1; i < 4; i++) assert.deepEqual(last.cpus[i].tlb, [{ mm: "Q", page: "B" }]);
});

test("render shows the whole run: one row per CPU with every phase, the summary and every step", () => {
  const html = r.render({ preset: "mixed" });
  assert.match(html, /<figure class="tlbsd"/);
  for (const name of ["rows", "summary", "steps"]) assert.match(html, new RegExp(`data-part="${name}"`));
  assert.doesNotMatch(html, /\sid="/);
  // No stepper: three menus and nothing else to press, all disabled at build time.
  assert.doesNotMatch(html, /<button\b/);
  assert.equal((html.match(/<select /g) ?? []).length, 3);
  assert.equal((html.match(/<select [^>]*disabled>/g) ?? []).length, 3);
  assert.equal(r.render({ preset: "nonsense" }), html);
  // Four rows of four phase cells each.
  assert.equal((html.match(/<tr data-cpu="/g) ?? []).length, 4);
  assert.equal((html.match(/<td data-label="/g) ?? []).length, 16);
  for (const c of fixture.cases) {
    const frames = m.build(c.remotes);
    // One numbered step per frame of the run.
    assert.equal((r.steps(frames).match(/<li>/g) ?? []).length, frames.length);
    const cells = r.cells(frames);
    assert.equal(cells.length, 4);
    // The phase columns show the frames the reference checked: the IPI goes to
    // exactly the CPUs that run P, and every other remote CPU flushes later.
    c.remotes.forEach((x, k) => {
      const row = cells[k + 1];
      assert.equal(/IPI: runs invlpg X/.test(row), x === "P", `${c.remotes} CPU ${k + 1} IPI`);
      assert.equal(/flushes P's whole PCID/.test(row), x !== "P", `${c.remotes} CPU ${k + 1} deferred flush`);
      // When munmap returns, a skipped CPU still holds the stale entry; a CPU that took the IPI does not.
      const atReturn = row.split("<td")[3];
      assert.equal(/tlbsd-stale/.test(atReturn), x !== "P", `${c.remotes} CPU ${k + 1} stale at return`);
    });
    const ipis = c.remotes.filter((x) => x === "P").length;
    assert.match(r.summary(frames), new RegExp(`IPIs: <b>${ipis}</b>`));
    assert.match(r.summary(frames), new RegExp(`deferred to the next switch to P: <b>${3 - ipis}</b>`));
    // The frames the columns read are the ones the reference names.
    assert.equal(frames[r.RETURNED].frame, "free");
    assert.equal(frames[r.ACKED].ipis, ipis);
  }
});

test("explanations fit the numbered list", () => {
  let longest = 0;
  for (const c of fixture.cases) for (const f of m.build(c.remotes)) longest = Math.max(longest, f.text.length);
  assert.ok(longest <= 250, `longest explanation is ${longest} characters`);
});

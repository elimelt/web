// The exchanges the text describes, the windows it gives, and rules that must
// hold at every moment the slider can reach.
import assert from "node:assert/strict";
import { test } from "node:test";
import { LONG, READY, SIFS, hears, play, tell, type Rules } from "./model.ts";
import { CHOICE, FIRST, plot, render } from "./render.ts";

const listen: Rules = { scene: "hidden", ask: false, deaf: false };
const ask: Rules = { scene: "hidden", ask: true, deaf: false };
const wait: Rules = { scene: "exposed", ask: false, deaf: false };
const anyway: Rules = { scene: "exposed", ask: false, deaf: true };
const range = (from: number, to: number) => Array.from({ length: to - from + 1 }, (_, i) => from + i);
const lost = (r: Rules, t: number) => play(r, t).sent.some((f) => f.kind === "frame" && f.hurt);

test("without asking, C ruins A's frame whenever the two overlap", () => {
  for (const t of range(-400, 400)) {
    const a = play(listen, t).sent.find((f) => f.by === "A")!;
    if (t > -LONG.frame && t < LONG.frame) assert.ok(a.hurt, String(t));
    if (t >= LONG.frame) assert.equal(a.hurt, null, String(t));
  }
});

test("with RTS and CTS, 88 µs are left, and a frame is lost only in the 16 before a CTS", () => {
  const trouble = range(-400, 400).filter((t) => play(ask, t).sent.slice(0, 2).some((f) => f.kind === "RTS" && f.hurt) || lost(ask, t));
  assert.equal(trouble[0], -44);
  assert.equal(trouble.at(-1), 44);
  assert.equal(trouble.length, 89);
  for (const t of range(-27, 27)) assert.match(tell(ask, t).text, /two RTS overlap/, String(t));
  for (const t of range(LONG.RTS, LONG.RTS + SIFS)) assert.match(tell(ask, t).text, /never heard it. It asks again in the middle of A/, String(t));
  for (const t of range(45, 400)) assert.match(tell(ask, t).text, /C hears B’s CTS/, String(t));
});

test("sending side by side works only if the frames end within 16 µs of each other", () => {
  for (const t of range(-280, 280)) assert.equal(play(anyway, t).told.length === 2, Math.abs(t) <= SIFS, String(t));
  // B always has A's frame. It is the ACK that is lost.
  for (const t of range(-280, 280)) assert.ok(play(anyway, t).got.includes("A") && play(anyway, t).got.includes("C"));
});

test("whoever listens and hears everything never costs a frame", () => {
  for (const t of range(-400, 400).filter((x) => x !== 0)) {
    const s = play(wait, t);
    assert.deepEqual(s.told.length, 2);
    assert.ok(s.sent.every((f) => !f.hurt));
  }
});

test("a frame is hurt exactly when something its receiver hears, or sends, overlaps it", () => {
  for (const r of [listen, ask, wait, anyway])
    for (const t of range(-100, 400)) {
      const { sent } = play(r, t);
      for (const f of sent) {
        const over = sent.some((g) => g !== f && g.start < f.end && f.start < g.end && (g.by === f.to || hears(r.scene, g.by, f.to)));
        assert.equal(f.hurt !== null, over, `${JSON.stringify(r)} ${t}`);
      }
    }
});

test("the words say that C or A waits exactly when it does", () => {
  for (const r of [listen, ask, wait, anyway])
    for (const t of range(READY.min, READY.max)) {
      const s = play(r, t);
      const said = tell(r, t).text;
      const who = s.waits.filter((w) => w.from < 400).map((w) => w.who);
      if (/waits/.test(said)) assert.ok(who.includes(/^C is first|^C asked first/.test(said) ? "A" : "C"), `${JSON.stringify(r)} ${t}`);
      else if (/starts/.test(said)) assert.equal(who.length, 0);
    }
});

test("every state draws and says something", () => {
  for (const scene of ["hidden", "exposed"] as const) {
    assert.match(render(scene), /disabled/);
    for (const [, change] of CHOICE[scene])
      for (let t = READY.min; t <= READY.max; t += 4) {
        const html = plot({ ...FIRST[scene].rules, ...change }, t);
        assert.doesNotMatch(html, /NaN|undefined|width:-/);
        assert.ok(tell({ ...FIRST[scene].rules, ...change }, t).text.length > 20);
      }
  }
});

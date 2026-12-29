import assert from "node:assert/strict";
import test from "node:test";
import { mulberry32 } from "../AlohaChannel/model.ts";
import { rowsHtml } from "./render.ts";
import { BYTES, KINDS, SENDING, WINDOW, collision, frameSlots, share, silence, timeline } from "./model.ts";

/** Independent reference: many stations toss coins, slot by slot. */
function toss(k: (typeof KINDS)[number], g: number, frame: number): number {
  const rand = mulberry32(99);
  const n = 200;
  let time = 0;
  let good = 0;
  for (let s = 0; s < 40000; s++) {
    let senders = 0;
    for (let i = 0; i < n; i++) if (rand() < g / n) senders++;
    if (senders === 1) good += frame;
    time += senders === 0 ? silence(k, frame) : senders === 1 ? frame : collision(k, frame);
  }
  return good / time;
}

test("shares agree with 200 stations tossing coins", () => {
  for (const k of KINDS) for (const g of [0.25, 1, 3]) for (const b of [64, 1518]) assert.ok(Math.abs(share(k, g, frameSlots(b)) - toss(k, g, frameSlots(b))) < 0.012, `${k} ${g} ${b}`);
});

test("numbers in the note", () => {
  const pct = (k: (typeof KINDS)[number], g: number, b: number) => Math.round(share(k, g, frameSlots(b)) * 100);
  assert.deepEqual(KINDS.map((k) => pct(k, 1, 1518)), [37, 57, 93]);
  assert.deepEqual(KINDS.map((k) => pct(k, 1, 64)), [37, 40, 43]);
  // CSMA does best at a quarter of a sender; CSMA/CD stays above 80% from a quarter to three.
  assert.equal(pct("csma", 0.25, 1518), 77);
  for (const g of SENDING) assert.ok(share("csma", g, frameSlots(1518)) <= share("csma", 0.25, frameSlots(1518)));
  for (const g of SENDING) if (g >= 0.25 && g <= 3) assert.ok(pct("cd", g, 1518) > 80);
});

test("silence is drawn as long as it lasts, a whole frame for ALOHA and a sliver for CSMA", () => {
  const frame = frameSlots(1518);
  const drawn = [...rowsHtml(1, 1518).matchAll(/class="ap-quiet" d="M([\d.]+) 19V23H([\d.]+)/g)].map((m) => Number(m[2]) - Number(m[1]));
  assert.equal(drawn.length, 3);
  for (const [i, long] of [frame, 1, 1].entries()) assert.ok(Math.abs(drawn[i] - long) < 0.36, `${drawn[i]} ${long}`);
});

test("a timeline fills its window without gaps, whatever the setting", () => {
  for (const k of KINDS)
    for (const g of SENDING)
      for (const b of BYTES) {
        const t = timeline(k, g, frameSlots(b), 5);
        assert.equal(t[0].from, 0);
        assert.equal(t.at(-1)!.to, WINDOW);
        for (let i = 1; i < t.length; i++) assert.ok(Math.abs(t[i].from - t[i - 1].to) < 1e-9);
      }
});

import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { HAND, LETTERS, OPENING, TWINS, floorOf, left, play, takeOver } from "./model.ts";
import { barsHtml, sameHtml } from "../three-places/render.ts";
import { sayHtml } from "./render.ts";

function* orders(n: number[], so = ""): Generator<string> {
  if (n.every((x) => !x)) yield so;
  for (let i = 0; i < n.length; i++) if (n[i]) yield* orders(n.map((x, j) => x - Number(i === j)), so + LETTERS[i]);
}
const table = (order: string) => new Map(play(order).places.flatMap((p) => (p ? [[p.letter, p.cards] as const] : [])));

test("no order of the hand loses every A, and with one A fewer 145,176 of 277,200 do", () => {
  let lost = 0;
  let all = 0;
  for (const o of orders([4, 3, 3, 2])) {
    all++;
    if (!table(o).has("A")) lost++;
  }
  assert.deepEqual([lost, all], [145176, 277200]);
  for (const o of orders([5, 3, 3, 2])) assert.ok(table(o).has("A"), o);
});

test("three places without throws, cut at the floor, are two places with throws", () => {
  for (const full of orders([3, 2, 2, 2])) {
    for (let n = 1; n <= full.length; n++) {
      const o = full.slice(0, n);
      const counters = takeOver(o);
      const floor = floorOf(counters);
      const { thrown } = play(o);
      assert.equal(floor, thrown.length);
      assert.ok(thrown.every((t) => new Set(t).size === 3));
      const over = new Map(counters.filter((c) => c.count > floor).map((c) => [c.letter, c.count - floor]));
      assert.deepEqual([...over].sort(), [...table(o)].sort());
      for (const c of counters) {
        const truth = [...o].filter((x) => x === c.letter).length;
        assert.ok(c.count - c.inherited <= truth && truth <= c.count);
        // The pale part of a bar never sticks out over the floor.
        assert.ok(c.inherited <= floor);
      }
    }
  }
});

test("the states the text names", () => {
  assert.deepEqual([...table(TWINS)], [["A", 2], ["D", 2]]);
  assert.equal(play(TWINS).thrown.length, 3);
  assert.deepEqual(left(HAND, TWINS), [0, 0, 0, 0]);
  assert.equal(play("ABCABCABDACD").places.join(), ",");
  assert.deepEqual(left("4332", "ABCABCABDACD"), [0, 0, 0, 0]);
  assert.equal(play(OPENING).thrown.length, 4);
  assert.deepEqual([...table(OPENING)], [["A", 1]]);
  assert.match(sayHtml(HAND, OPENING), /A has a counter/);
  assert.match(sayHtml(HAND, "BBCA"), /A, B and C are discarded/);
  assert.match(sameHtml(TWINS), /3 decrement steps, holds <b>A 2<\/b> and <b>D 2/);
  assert.match(barsHtml(TWINS), /5, of which 3 taken over/);
  assert.match(barsHtml(""), /floor 0/);
  // The ninth card raises the last counter on the floor, which is a throw.
  const stands = (n: number) => takeOver(TWINS.slice(0, n)).map((c) => c.letter + c.count).join(" ");
  assert.deepEqual([stands(8), stands(9)], ["A3 B3 C2", "A3 B3 C3"]);
  assert.deepEqual([8, 9].map((n) => play(TWINS.slice(0, n)).thrown.length), [2, 3]);
  assert.equal(takeOver(TWINS).find((c) => c.letter === "A")!.inherited, 0);
});

test("too many of a letter, or another letter, can't be played", () => {
  assert.equal(left(HAND, "AAAAAA"), null);
  assert.equal(left(HAND, "E"), null);
});

test("the printed code agrees with the game", () => {
  const cwd = fileURLToPath(new URL("../../../../../../content/algorithms/probabilistic/heavy-hitter-experiments/", import.meta.url));
  const some = [...orders([4, 3, 3, 2])].filter((_, i) => i % 997 === 0);
  const py = `import json,sys\nfrom counters import *\nprint(json.dumps([[misra_gries(o,2),*space_saving(o,3)] for o in json.load(sys.stdin)]))`;
  const out = JSON.parse(execFileSync("python3", ["-B", "-c", py], { cwd, input: JSON.stringify(some), encoding: "utf8" })) as Record<string, number>[][];
  some.forEach((o, i) => {
    assert.deepEqual(Object.entries(out[i][0]).sort(), [...table(o)].sort());
    // Which of two equal smallest counters goes is free, so compare the counts alone.
    assert.deepEqual(Object.values(out[i][1]).sort(), takeOver(o).map((c) => c.count).sort());
  });
});

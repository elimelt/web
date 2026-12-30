import assert from "node:assert/strict";
import { test } from "node:test";
import { SEGMENTS, lit } from "./digits/model.ts";
import { BLOCKS, MAPS, WINDOW, add, cellAt, cells, cellsText, count, fewest, id, judge, parseCells, parseLoops, primes, product, toBlock, touching, zerosIn } from "./model.ts";
import { under } from "./plane.ts";
import reference from "./reference.json" with { type: "json" };
import { draftHtml, labelsHtml, loopsHtml, recolour, start, sumHtml, verdictHtml } from "./wallpaper/render.ts";

const fn = (name: keyof typeof MAPS) => ({ on: [...MAPS[name].on], dc: [...MAPS[name].dc] });
/** Loops in the text that are not where the maps start. */
const UNWRAPPED = "A'B'C', AB'C', A'C'D, A'B'CD', AB'CD'";
const ONES_ONLY = "A'C, B'C'D', A'BD, AB'C'";
const withLoops = (name: keyof typeof MAPS, loops: string) => ({ ...start(name), loops: recolour([], parseLoops(loops)), active: 0 });
const ids = (blocks: ReturnType<typeof parseLoops>) => blocks.map(id).sort();

test("cells touch exactly when they differ in one input", () => {
  for (let r = 0; r < 4; r++) for (let c = 0; c < 4; c++) {
    const m = cellAt(r, c);
    const beside = [cellAt(r - 1, c), cellAt(r + 1, c), cellAt(r, c - 1), cellAt(r, c + 1)].sort((a, b) => a - b);
    assert.deepEqual(beside, [m ^ 1, m ^ 2, m ^ 4, m ^ 8].sort((a, b) => a - b));
  }
});

test("in counting order two of every cell's four neighbours change two digits", () => {
  for (let r = 0; r < 4; r++) for (let c = 0; c < 4; c++) {
    const two = touching(r, c, [0, 1, 2, 3]).filter((t) => t.changed.toString(2).replaceAll("0", "").length === 2);
    assert.equal(two.length, 2);
  }
});

test("the 81 blocks are the 81 products, and a product holds exactly its cells", () => {
  assert.equal(new Set(BLOCKS.map(id)).size, 81);
  for (const b of BLOCKS) {
    const p = product(b);
    assert.equal(cells(b).length, 2 ** (4 - p.length));
    const by = Array.from({ length: 16 }, (_, m) => m).filter((m) => p.every((l) => Boolean((m >> (3 - "ABCD".indexOf(l.name))) & 1) !== l.bar));
    assert.deepEqual([...cells(b)].sort((x, y) => x - y), by);
  }
});

test("primes and the shortest length agree with minimize.py on 400 functions", () => {
  assert.equal(reference.length, 400);
  for (const f of reference) {
    assert.deepEqual(ids(primes(f)), f.primes);
    assert.equal(fewest(f), f.literals);
  }
});

test("the maps are what the note says", () => {
  assert.deepEqual([UNWRAPPED, "BD", ONES_ONLY].map((l) => count(parseLoops(l))), [17, 2, 11]);
  const starts = Object.fromEntries((["corners", "trap", "segment", "zeros"] as const).map((n) => [n, count(parseLoops(MAPS[n].loops))]));
  assert.deepEqual(starts, { corners: 7, trap: 12, segment: 6, zeros: 6 });
  assert.deepEqual([fewest(fn("corners")), fewest(fn("trap")), fewest(fn("segment")), fewest(fn("zeros"))], [7, 12, 6, 6]);
  assert.equal(fewest({ on: [...MAPS.segment.on], dc: [] }), 11);
  assert.deepEqual([...MAPS.zeros.on, ...MAPS.corners.on].sort((a, b) => a - b), Array.from({ length: 16 }, (_, m) => m));
  for (const [map, loops] of [["corners", "B'D', B'C', A'C'D"], ["trap", "A'C'D, ACD, A'BC, ABC'"], ["segment", "A, C, BD, B'D'"], ["zeros", "CD, BD', AB"]] as const) {
    const blocks = parseLoops(loops);
    assert.ok(blocks.every((b) => !zerosIn(b, fn(map)).length));
    assert.ok(judge(fn(map), blocks).shortest, map);
  }
  const greedy = judge(fn("trap"), parseLoops("BD, A'C'D, ACD, A'BC, ABC'"));
  assert.deepEqual([greedy.left.length, greedy.literals, greedy.shortest], [0, 14, false]);
});

test("the function on 1 to 6: a ring of six blocks, none essential, two shortest covers", () => {
  const f = { on: parseCells("1-6")!, dc: parseCells("8-15")! };
  const p = primes(f);
  assert.equal(p.length, 6);
  for (const m of f.on) assert.equal(p.filter((b) => cells(b).includes(m)).length, 2);
  for (const loops of ["C'D, BD', B'C", "B'D, CD', BC'"]) {
    const j = judge(f, parseLoops(loops));
    assert.deepEqual([j.literals, j.shortest], [6, true]);
  }
});

test("the segments' covers are shortest and light the codes the note names", () => {
  for (const [name, s] of Object.entries(SEGMENTS)) {
    assert.ok(judge({ on: s.on, dc: [10, 11, 12, 13, 14, 15] }, parseLoops(s.cover)).shortest, name);
    for (let n = 0; n < 10; n++) assert.equal(lit(n).includes(name), s.on.includes(n));
  }
  const digit = (n: number) => lit(n).join("");
  assert.deepEqual([11, 12, 15, 13, 14].map(digit), [9, 9, 9, 5, 6].map(digit));
  assert.equal(digit(10), "abdefg");
});

test("drags: over any edge, too long, and three wide", () => {
  assert.equal(id(toBlock({ r0: -1, c0: -1, r1: 0, c1: 0 }) as never), "B'D'");
  assert.equal(id(toBlock({ r0: 4, c0: 4, r1: 3, c1: 3 }) as never), "B'D'");
  assert.equal(id(toBlock({ r0: 0, c0: -1, r1: 0, c1: 4 }) as never), "A'B'");
  assert.equal(id(toBlock({ r0: -1, c0: -1, r1: 4, c1: 4 }) as never), "1");
  assert.deepEqual(toBlock({ r0: 0, c0: 0, r1: 0, c1: 2 }), { h: 1, w: 3 });
  const area = { left: 10, top: 20, width: 600, height: 600 };
  assert.deepEqual(under(11, 21, area), { r: -1, c: -1 });
  assert.deepEqual(under(260, 170, area), { r: 0, c: 1 });
  assert.deepEqual(under(9999, -5, area), { r: -1, c: 4 });
});

test("a loop swallows the ones inside it, and one inside another is refused", () => {
  let loops = parseLoops(UNWRAPPED);
  loops = add(loops, parseLoops("B'D'")[0]).loops;
  loops = add(loops, parseLoops("B'C'")[0]).loops;
  assert.deepEqual(ids(loops), ["A'C'D", "B'C'", "B'D'"]);
  assert.equal(id(add(loops, parseLoops("A'B'C'")[0]).inside!), "B'C'");
});

test("a loop is drawn at every repeat, and its name lands inside the picture", () => {
  const s = start("corners");
  s.loops = [{ block: parseLoops("B'D'")[0], colour: 0 }];
  assert.equal(loopsHtml(s).match(/km-loop/g)!.length, 4);
  for (const b of BLOCKS) {
    s.loops = [{ block: b, colour: 0 }];
    const [, x, y] = /km-name.*?left:([\d.]+)%;top:([\d.]+)%/.exec(loopsHtml(s))!.map(Number);
    assert.ok(x > 16 && x < 84 && y > 14 && y < 86, `${id(b)} at ${x}, ${y}`);
  }
  assert.equal(WINDOW.length, 6);
});

test("labels mark the digits a loop fixes", () => {
  const html = labelsHtml(withLoops("trap", "BD"));
  // B is the second digit of rows 01 and 11, D of columns 01 and 11.
  assert.equal(html.match(/km-fixed/g)!.length, 4);
  assert.equal(html.match(/km-free/g)!.length, 4);
});

test("words", () => {
  for (const n of ["corners", "trap", "segment", "zeros"] as const) assert.match(verdictHtml(start(n)), /no cover has fewer/);
  assert.match(verdictHtml(withLoops("corners", UNWRAPPED)), /17 literals<\/b>\. Every 1 is covered, but a cover with fewer exists/);
  assert.match(verdictHtml(withLoops("trap", "BD")), /2 literals<\/b> so far\. 4 of the 8 ones are still outside/);
  assert.match(sumHtml(start("zeros")), /km-bar">F/);
  assert.equal(draftHtml(start("trap")), "");
});

test("a loop keeps its colour when the text adds or removes others", () => {
  const five = recolour(withLoops("trap", "BD").loops, parseLoops("BD, A'C'D, ACD, A'BC, ABC'"));
  assert.deepEqual(five.map((l) => l.colour), [0, 1, 2, 3, 4]);
  assert.deepEqual(recolour(five, parseLoops("A'C'D, ACD, A'BC, ABC'")).map((l) => l.colour), [1, 2, 3, 4]);
  assert.deepEqual(recolour(five, parseLoops("ABC', BD, AB")).map((l) => l.colour), [4, 0, 1]);
});

test("cells as text", () => {
  assert.equal(cellsText(MAPS.zeros.on), "3, 4, 6, 7, 11-15");
  assert.equal(cellsText([]), "");
  for (const f of reference) assert.deepEqual(parseCells(cellsText(f.on)), f.on);
});

test("typed cells", () => {
  assert.deepEqual(parseCells("0, 2 8-10"), [0, 2, 8, 9, 10]);
  assert.deepEqual(parseCells(""), []);
  for (const bad of ["16", "x", "5-3", "1,,a", "999"]) assert.equal(parseCells(bad), null, bad);
});

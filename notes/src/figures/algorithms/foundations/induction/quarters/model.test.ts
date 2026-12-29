import assert from "node:assert/strict";
import { test } from "node:test";
import { SIZE, across, cells, judge, placeHole, placePiece, tile, turn, type Cell, type Piece } from "./model.ts";
import { START } from "./render.ts";

const everyCell = (size: number): Cell[] => Array.from({ length: size * size }, (_, i) => [Math.floor(i / size), i % size]);
const everyPiece = (size: number): Piece[] =>
  Array.from({ length: size - 1 }, (_, row) => Array.from({ length: size - 1 }, (_, col) => [0, 1, 2, 3].map((out) => ({ row, col, out }))).flat()).flat();
const key = (c: Cell) => c.join();

test("the recursion covers every square but the missing one, exactly once, for every hole", () => {
  for (const size of [1, 2, 4, 8, 16]) {
    for (const hole of everyCell(size)) {
      const pieces = tile(hole, size);
      assert.equal(pieces.length, (size * size - 1) / 3);
      const covered = pieces.flatMap((p) => cells(p.piece)).map(key);
      assert.deepEqual([...covered, key(hole)].sort(), everyCell(size).map(key).sort());
    }
  }
});

test("exactly one first piece works, whatever the hole", () => {
  const counts = new Set<number>();
  for (const hole of everyCell(SIZE)) {
    // Counted from the squares, not through judge(): clear each quarter and see what is gone.
    const legal = everyPiece(SIZE).filter((p) => !cells(p).some((c) => key(c) === key(hole)));
    const good = legal.filter((p) => {
      const gone = new Set([hole, ...cells(p)].map(key));
      return [0, 4].every((r) => [0, 4].every((c) => everyCell(4).filter(([i, j]) => gone.has(key([i + r, j + c]))).length === 1));
    });
    assert.deepEqual(good, [across(hole)]);
    assert.deepEqual(everyPiece(SIZE).filter((p) => judge(hole, p).works), good);
    counts.add(legal.length);
    // The number in the text, for the board as it is first drawn.
    if (key(hole) === key(START.hole)) assert.equal(legal.length, 184);
  }
  assert.deepEqual([Math.min(...counts), Math.max(...counts)], [184, 193]);
});

test("a middle square missing leaves four quarters that each lack a corner", () => {
  for (const hole of [[3, 3], [3, 4], [4, 3], [4, 4]] as Cell[]) {
    const lost = [...cells(across(hole)), hole].map(([r, c]) => key([r % 4, c % 4]));
    assert.deepEqual(lost.sort(), ["0,0", "0,3", "3,0", "3,3"]);
  }
});

test("a corner missing leaves quarters that lack a corner too, at every size", () => {
  for (const size of [2, 4, 8, 16]) {
    const h = size / 2;
    for (const hole of [[0, 0], [0, size - 1], [size - 1, 0], [size - 1, size - 1]] as Cell[]) {
      for (const [r, c] of [...cells(across(hole, size)), hole]) assert.ok([0, h - 1].includes(r % h) && [0, h - 1].includes(c % h));
    }
  }
});

test("moves stay on the board, and four turns bring a piece back", () => {
  const p = { row: 0, col: 6, out: 1 };
  assert.deepEqual(placePiece(p, -3, 12), { row: 0, col: 6, out: 1 });
  assert.deepEqual(placeHole(9, -1), [7, 0]);
  assert.deepEqual(turn(turn(turn(turn(p)))), p);
  assert.equal(new Set([p, turn(p), turn(turn(p)), turn(turn(turn(p)))].map((x) => x.out)).size, 4);
});

test("the figure opens on a piece that doesn't work", () => {
  const v = judge(START.hole, START.piece);
  assert.equal(v.works, false);
  assert.equal(v.overlaps, false);
});

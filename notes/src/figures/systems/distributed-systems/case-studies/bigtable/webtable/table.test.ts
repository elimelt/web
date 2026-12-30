import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { look, tabletsOf } from "../row-order/model.ts";
import { act, opening } from "../file-names/render.ts";
import { shown, short } from "../read-zoom/render.ts";
import { apply, canDo, inEntry, start, type Op } from "./files.ts";
import { BLOCK, CELLS, ROWS, address, build, makeFilter, mayHold, read, rowName } from "./table.ts";

const TSV = new URL("../../../../../../../content/systems/distributed-systems/case-studies/bigtable-experiments/webtable.tsv", import.meta.url);
const recorded = readFileSync(TSV, "utf8").trimEnd().split("\n").map((l) => l.split("\t"));
const table = build();

test("the packed cells are the recorded links", () => {
  assert.equal(CELLS.length, recorded.length);
  recorded.forEach(([row, note, words, day], i) => assert.deepEqual([CELLS[i].row, CELLS[i].note, CELLS[i].words, CELLS[i].day], [row, note, words, day]));
  assert.equal(ROWS.length, 2484);
});

test("a read returns what a scan of the recorded links returns, filters or not", () => {
  const all = new Map<string, string[]>();
  for (const [row, note] of recorded) all.set(row, [...(all.get(row) ?? []), note]);
  const absent = ROWS.map((r) => `${r}x`).concat(["a.b/", "zzz/", "/"]);
  for (const row of [...ROWS, ...absent]) {
    for (const filters of [true, false]) {
      const r = read(table, row, filters);
      assert.deepEqual(r.cells.map((c) => c.note), all.get(row) ?? [], row);
    }
  }
});

test("tablets, files and blocks partition the table", () => {
  assert.equal(table.length, 8);
  const inAll = table.flatMap((t) => [...t.memory, ...t.files.flatMap((f) => f.blocks.flatMap((b) => b.cells))]);
  assert.equal(new Set(inAll).size, CELLS.length);
  assert.equal(inAll.length, CELLS.length);
  for (const t of table) {
    assert.equal(t.files.length, 5);
    for (const f of t.files) {
      const names = f.blocks.flatMap((b) => b.cells.map((c) => c.row));
      assert.deepEqual(names, [...names].sort());
      for (const b of f.blocks) assert.ok(b.bytes <= BLOCK);
    }
  }
});

test("a filter never denies a row it holds, and errs at about the theoretical rate", () => {
  const f = makeFilter(ROWS);
  assert.ok(ROWS.every((r) => mayHold(f, r)));
  const wrong = ROWS.filter((r) => mayHold(f, `${r}?absent`)).length / ROWS.length;
  // (1 - e^(-7/10))^7 = 0.82%
  assert.ok(wrong > 0.003 && wrong < 0.015, `${wrong}`);
});

test("addresses turn around and back", () => {
  for (const r of ROWS) assert.equal(rowName(address(r)), r);
  assert.equal(rowName("https://maps.google.com/index.html#x"), "com.google.maps/index.html");
  assert.equal(rowName("  "), "");
  assert.equal(rowName("example.org"), "org.example/");
});

test("numbers the text gives", () => {
  const mit = look("mit.edu");
  assert.deepEqual([mit.pages.length, tabletsOf(mit.written).size, tabletsOf(mit.turned).size], [32, 5, 1]);
  const mean = (filters: boolean) => ROWS.reduce((n, r) => n + read(table, r, filters).blocks, 0) / ROWS.length;
  assert.deepEqual([mean(true).toFixed(2), mean(false).toFixed(2)], ["1.06", "4.77"]);
  const crash = act(opening(), "crash");
  assert.equal((crash.steps.at(-1)!.replayed / 1024).toFixed(1), "5.3");
  assert.equal((crash.store.files.slice(0, 3).flatMap((f) => f.cells).reduce((n, c) => n + c.bytes, 0) / 1024).toFixed(0), "42");
  assert.equal(look("").pages.length, 0);
  assert.equal(look("nosuch.example").pages.length, 0);
});

test("whatever the steps, every tablet still holds exactly its own cells", () => {
  let seed = 7;
  const rnd = (n: number) => (seed = (seed * 48271) % 2147483647) % n;
  const ops: Op[] = ["flush", "split", "crash", "merge"];
  for (let run = 0; run < 60; run++) {
    let s = start();
    const all = s.entries.reduce((n, e) => n + e.memory.length, 0) + s.files.reduce((n, f) => n + f.cells.length, 0);
    for (let k = 0; k < 14; k++) {
      const e = s.entries[rnd(s.entries.length)];
      const op = ops[rnd(4)];
      if (!canDo(s, e.id, op)) continue;
      const before = s.files.filter((f) => !s.dead.includes(f.name));
      const { store, step } = apply(s, e.id, op);
      if (op === "split" || op === "crash") {
        assert.deepEqual(store.files, before);
        assert.equal(step.read + step.written, 0);
      }
      s = store;
      const cells = s.entries.flatMap((x) => [...x.memory, ...inEntry(s, x)]);
      assert.equal(cells.length, all);
      assert.equal(new Set(cells).size, all);
      for (const x of s.entries) {
        for (const c of x.memory) assert.ok(c.row >= s.rows[x.from] && c.row <= s.rows[x.to - 1]);
        assert.ok(s.servers.includes(x.server));
        assert.ok(x.files.every((f) => s.files.some((g) => g.name === f)));
      }
      const named = new Set(s.entries.flatMap((x) => x.files));
      assert.deepEqual(s.files.filter((f) => !named.has(f.name)).map((f) => f.name), s.dead);
    }
  }
});

test("a merged half leaves the old files to the other half", () => {
  let s = opening();
  s = act(s, "merge");
  assert.equal(s.store.dead.length, 0);
  assert.match(s.steps.at(-1)!.text, /Another row still names f1, f2 and f3/);
});

test("cells of one row have different columns, and so different labels", () => {
  const notes = CELLS.filter((c) => c.row === "org.arxiv/abs/1706.03762").map((c) => short(c.note));
  assert.equal(new Set(notes).size, 6);
  assert.ok(notes.includes("ml/index") && notes.includes("deep-learning/index"));
});

test("the block shown is the one with most of the answer, unless another file is asked for", () => {
  const r = read(table, rowName("arxiv.org/abs/1706.03762"), true);
  assert.deepEqual([r.blocks, r.bytes, r.wanted], [2, 1922, 675]);
  assert.deepEqual(r.files.map((f) => f.cells.length), [0, 1, 5, 0, 0]);
  assert.equal(shown(r, -1), 2);
  assert.equal(shown(r, 1), 1);
  assert.equal(shown(read(table, "org.arxiv/abs/9999.99999", true), -1), -1);
  // No answer without filters: the first file that was read.
  assert.equal(shown(read(table, "org.arxiv/abs/1706.0376x", false), -1), 0);
});

import assert from "node:assert/strict";
import { test } from "node:test";
import { EVERY, cut, parse, place, runName, tape, type Program } from "./model.ts";
import { OPENS, foundHtml, render } from "./render.ts";
import data from "./cuts.json" with { type: "json" };

const p = (name: string): Program => parse(name).program;
const at = (state: string) => {
  const s = parse(state);
  const rows = tape(s.program);
  const k = place(rows, s.at);
  const waiting = cut(rows, k, new Set()).waiting;
  return cut(rows, k, new Set(s.lost.map((n) => waiting[n - 1])));
};
/** Every config that any cut in rows from..to can leave, over all combinations. */
const reach = (name: string, from: number, to: number): Set<string> => {
  const rows = tape(p(name));
  const all = new Set<string>();
  for (let k = from; k <= to; k++) {
    const w = cut(rows, k, new Set()).waiting;
    for (let m = 0; m < 1 << w.length; m++) all.add(cut(rows, k, new Set(w.filter((_, b) => (m >> b) & 1))).found.config);
  }
  return all;
};
const saved = (name: string) => place(tape(p(name)), "saved");
const end = (name: string) => tape(p(name)).length;

test("every program the reader can set was recorded, with a letter for each combination", () => {
  assert.equal(EVERY.length, 18);
  for (const prog of EVERY) {
    const rows = tape(prog);
    let waiting = 0;
    for (const r of rows) {
      if (r.kind === "write") assert.equal(r.o!.length, 2 ** ++waiting, runName(prog));
      if (r.kind === "flush") assert.equal(r.o!.length, 2 ** (waiting = 0), runName(prog));
    }
    assert.equal(rows.at(-1)!.kind === "off", false);
  }
});

test("under a journal, config changes only when a commit block lands", () => {
  for (const prog of EVERY.filter((q) => q.how !== "overwrite")) {
    const rows = tape(prog);
    for (let k = 1; k <= rows.length; k++) {
      const w = cut(rows, k, new Set()).waiting;
      const commits = w.filter((i) => rows[i].text === "journal: commit block");
      for (let m = 0; m < 1 << w.length; m++) {
        const lost = new Set(w.filter((_, b) => (m >> b) & 1));
        const same = new Set(commits.filter((i) => lost.has(i)));
        assert.equal(cut(rows, k, lost).found.config, cut(rows, k, same).found.config);
      }
    }
  }
});

test("what each way of saving can leave", () => {
  const all = (name: string) => [...reach(name, 0, end(name))].sort();
  const after = (name: string) => [...reach(name, saved(name), end(name))].sort();
  assert.deepEqual(all("rename"), ["N6000", "O6000"]);
  assert.deepEqual(all("rename-raw"), ["N6000", "O6000", "empty"]);
  assert.deepEqual(all("rename-f-raw"), ["N6000", "O6000"]);
  assert.deepEqual(after("rename-f"), ["N6000", "O6000"]);
  assert.deepEqual(after("rename-d-raw"), ["N6000", "empty"]);
  assert.deepEqual(after("rename-fd"), ["N6000"]);
  assert.deepEqual(after("rename-fd-raw"), ["N6000"]);
  assert.deepEqual(all("rename-fd-raw"), ["N6000", "O6000"]);
  assert.deepEqual(all("truncate"), ["N6000", "O6000"]);
  assert.deepEqual(all("truncate-raw"), ["N6000", "O6000", "empty"]);
  assert.deepEqual(all("truncate-fx"), ["N6000", "O6000", "empty"]);
  assert.deepEqual(after("truncate-x"), ["N6000", "empty"]);
  assert.deepEqual(all("overwrite-f"), ["N4096 O1904", "N6000", "O4096 N1904", "O6000"]);
});

test("a write stands below the call that caused it", () => {
  const texts = (name: string) => tape(p(name)).map((r) => r.text);
  for (const [name, call] of [["rename", "rename("], ["rename-d", "rename("], ["truncate", "close("], ["truncate-x", "close("], ["rename-f", "fsync(fd)"], ["truncate-fx", "fsync(fd)"]]) {
    const t = texts(name);
    const before = tape(p(name)).slice(0, t.indexOf("new text, first 4 KiB")).filter((r) => r.kind === "call");
    assert.ok(before.at(-1)!.text.startsWith(call), name);
  }
});

test("the states the text names say what the text says", () => {
  assert.equal(at(OPENS).found.config, "empty");
  assert.deepEqual([at(OPENS).saved, Math.round(at(OPENS).from!), Math.round(at(OPENS).to!)], [true, 6, 31]);
  const is = (state: string, config: string, ways: number, same: number) => {
    const c = at(state);
    assert.deepEqual([c.found.config, c.ways, c.same], [config, ways, same], state);
  };
  is("truncate-fx-raw flush2", "empty", 1, 1);
  is("rename before1", "O6000", 16, 16);
  is("rename commit1", "N6000", 2, 1);
  is("overwrite-f text -1", "O4096 N1904", 4, 1);
  is("rename-d-raw saved", "empty", 1, 1);
  is("rename-f-raw saved", "O6000", 1, 1);
  is("truncate-x gap1", "empty", 4, 4);
  assert.match(foundHtml(at(OPENS)), /already printed/);
  assert.match(render(), /6 to 31 seconds after/);
});

test("the append without a journal can pass e2fsck and hold another file's bytes; with one it never does", () => {
  const of = (run: "append" | "append-nojournal") => data.runs[run].flatMap((r) => [...((r as { o?: string }).o ?? "")].map((c) => data.states[c.charCodeAt(0) - 97]));
  assert.ok(of("append-nojournal").some((s) => s.config === "O4096 S4096" && s.fsck === "clean"));
  assert.ok(of("append").every((s) => !s.config.includes("S")));
});

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { CHANGED, COUNT, RULES, RUNS, SPAN, refused, verdict } from "./model.ts";
import { render } from "./render.ts";

const dir = new URL("../../../../../../../content/systems/security/red-and-blue/a-first-exercise-experiments/", import.meta.url);
const read = (name: string) => readFileSync(new URL(name, dir), "utf8");

test("the card says what the printed scorecards say", () => {
  RUNS.forEach((run, n) => {
    const rows = read(`run-${n + 1}.txt`).trim().split("\n").slice(1);
    assert.equal(rows.length, COUNT);
    rows.forEach((row, i) => {
      const [stopped, lines, alarm] = row.slice(24).trim().split(/\s{2,}/).map((x) => x.trim());
      const v = verdict(run[i]);
      assert.equal(row.slice(0, 24).trim(), run[i].what);
      assert.equal(v.stopped, stopped === "yes");
      assert.equal(v.lines, lines === "-" ? "no line" : `${lines} line${lines === "1" ? "" : "s"}`);
      assert.equal(v.alarm, alarm === "-" ? "no alarm" : `alarm after ${alarm}`);
    });
  });
});

test("every line that a step claims stands in the recorded log", () => {
  RUNS.forEach((run, n) => {
    const log = read(`run-${n + 1}.log.jsonl`).trim().split("\n").map((l) => JSON.parse(l));
    for (const s of run)
      for (const line of [s.first, s.last]) {
        if (!line) continue;
        const { at, ...rest } = line;
        assert.ok(log.some(({ at: when, ...other }) => when.endsWith(at as string) && JSON.stringify(other) === JSON.stringify(rest)), `${n + 1}/${s.step}`);
      }
  });
});

test("nobody read the budget on record while the log was off", () => {
  for (const n of [1, 2, 3]) assert.ok(!read(`run-${n}.log.jsonl`).includes("budget.csv"));
});

test("what the text and the notes under the steps claim", () => {
  const [one, two, three] = RUNS;
  assert.deepEqual(one.filter((s) => s.stopped).map((s) => s.step), [3]);
  assert.deepEqual(one.filter((s) => s.alerts.length).map((s) => s.step), [1]);
  assert.deepEqual(one.filter((s) => !s.lines.length).map((s) => s.step), [5, 6, 8]);
  assert.deepEqual(two.filter((s) => s.stopped).map((s) => s.step), [1, 3, 6]);
  assert.deepEqual(two.filter((s) => !s.alerts.length).map((s) => s.step), [1, 3]);
  assert.equal(two.filter((s, i) => s.alerts.length && !one[i].alerts.length).length, 6);
  assert.equal(two.flatMap((s) => s.alerts).length, 10);
  assert.deepEqual(two.map((s) => s.lines.length), [10, 1, 1, 1, 1, 4, 12, 2]);
  assert.equal(two[0].lines.filter(([, e]) => refused(e)).length, 5);
  assert.deepEqual(three.filter((s) => !s.alerts.length).map((s) => s.step), [3]);
  // The alarm about the copying came after the last file.
  assert.ok(two[6].alerts[0].after > two[6].acts.at(-1)! + 0.1);
  assert.equal(two[6].got, "12 of 12 files copied");
});

test("everything drawn fits the strip, and every rule has words", () => {
  for (const s of RUNS.flat()) {
    for (const t of [...s.acts, ...s.lines.map(([t]) => t), ...s.alerts.slice(0, 1).map((a) => a.after)]) assert.ok(t >= 0 && t <= SPAN);
    for (const a of s.alerts) assert.ok(RULES[a.rule]);
  }
  assert.equal(CHANGED.length, COUNT);
});

test("it draws with any step open and with none", () => {
  for (let open = 0; open <= COUNT; open++) {
    const html = render(open);
    assert.equal((html.match(/class="detail"/g) ?? []).length, open ? 1 : 0);
    assert.ok(!/undefined|NaN/.test(html));
  }
  assert.match(render(1), /Third run/);
  assert.doesNotMatch(render(2), /Third run/);
});

test("the card and the seconds printed in the note are the recorded ones", () => {
  const note = readFileSync(new URL("../a-first-exercise.mdx", dir), "utf8");
  assert.ok(note.includes(read("run-1.txt").trimEnd()));
  const [first, second, third] = RUNS;
  assert.ok(note.includes(`left after ${second[6].acts.at(-1)!.toFixed(1)} seconds, and the alarm rang after ${second[6].alerts[0].after}.`));
  assert.ok(note.includes(`it rang after ${third[0].alerts[0].after} seconds, against ${first[0].alerts[0].after} in the first`));
});

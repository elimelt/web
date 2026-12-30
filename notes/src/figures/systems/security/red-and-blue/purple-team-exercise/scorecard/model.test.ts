import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { CHANGED, COUNT, LABELS, RULES, RUNS, SPAN, refused, verdict } from "./model.ts";
import { render } from "./render.ts";

const dir = new URL("../../../../../../../content/systems/security/red-and-blue/purple-team-exercise-experiments/", import.meta.url);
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
  assert.equal(LABELS.length, COUNT);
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

test("the table in the note holds the recorded first run, and the seconds in the text hold", () => {
  const note = readFileSync(new URL("../purple-team-exercise.mdx", dir), "utf8");
  const [first, second, third] = RUNS;
  const rows = [...note.matchAll(/^\| \d\. .*\|$/gm)].map(([row]) => row.split("|").slice(2, 5).map((c) => c.trim()));
  assert.deepEqual(rows, first.map((s) => [s.stopped ? "yes" : "no", `${s.lines.length}`, s.alerts.length ? `after ${s.alerts[0].after.toFixed(1)} s` : "none"]));
  const last = second[6].acts.at(-1)!;
  const rang = second[6].alerts[0].after;
  assert.ok(last > 2.7 && last < 3.1 && rang - last > 1.7 && rang - last < 2);
  assert.ok(second[4].alerts[0].after < 4);
  assert.equal(third[0].alerts[0].after, 6.7);
  assert.equal(first[0].alerts[0].after, 6.7);
  assert.ok(second.every((s) => !s.alerts.length || s.alerts[0].after < 5));
});

test("in the first run the log fell silent once, during the last step", () => {
  const at = (line: string) => Date.parse(JSON.parse(line).at);
  const times = read("run-1.log.jsonl").trim().split("\n").map(at).filter((t) => t >= Date.parse("2027-01-05T02:40"));
  const gaps = times.slice(1).map((t, i) => ({ after: times[i], long: (t - times[i]) / 1000 })).sort((a, b) => b.long - a.long);
  assert.ok(gaps[0].long > 4.4 && gaps[0].long < 4.6 && gaps[1].long < 1.6);
  const step = JSON.parse(read("run-1.json")).steps[7];
  const began = (gaps[0].after - Date.parse("2027-01-05T02:40")) / 1000;
  assert.ok(began < step.start && began + gaps[0].long > step.end - 1);
});

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { lifeAndDeath, twoMaps } from "./record.ts";
import { render as remains } from "./what-remains/render.ts";
import { render as maps } from "./two-maps/render.ts";

const folder = new URL("../../../../../../content/systems/operating-systems/kernels-and-processes/", import.meta.url);
const text = readFileSync(new URL("processes-experiments/record.txt", folder), "utf8");
const page = readFileSync(new URL("processes.mdx", folder), "utf8");
const json = (name: string) => JSON.parse(readFileSync(new URL(`./${name}/data.json`, import.meta.url), "utf8"));

test("both figures hold the recorded values", () => {
  assert.deepEqual(json("what-remains"), lifeAndDeath(text));
  assert.deepEqual(json("two-maps"), twoMaps(text));
});

test("an exited process keeps its record and nothing the record pointed to", () => {
  const { alive, exited } = lifeAndDeath(text);
  assert.deepEqual([exited.name, exited.pid, exited.ppid], [alive.name, alive.pid, alive.ppid]);
  assert.deepEqual([exited.state, exited.exe, exited.cwd, exited.files, exited.maps, exited.rssKb], ["Z", "-", "-", 0, 0, 0]);
  const html = remains();
  for (const v of [alive.pid, alive.ppid, alive.exe, alive.cwd, alive.maps]) assert.ok(html.includes(String(v)), String(v));
});

test("the regions are drawn from high to low addresses, and exec moves every one", () => {
  const { before, after } = twoMaps(text);
  assert.equal(before.pid, after.pid);
  const order = ["stack", "library", "heap", "data", "handler"] as const;
  for (const m of [before, after]) {
    const at = order.map((k) => BigInt(m[k]));
    assert.deepEqual(at, [...at].sort((a, b) => (a < b ? 1 : -1)));
    const html = maps();
    const drawn = order.map((k) => html.indexOf(m[k].slice(2)));
    assert.ok(drawn.every((d, i) => d >= 0 && (i === 0 || d > drawn[i - 1])));
  }
  for (const k of order) assert.notEqual(before[k], after[k]);
  assert.match(text, new RegExp(`old +${before.handler} is not mapped`));
});

test("numbers and output printed on the page are the recorded ones", () => {
  const { exited } = lifeAndDeath(text);
  for (const line of [`${exited.pid} ${exited.ppid} Z        0 [sleep] <defunct>`, `${exited.pid} Z    [sleep] <defunct>`]) {
    assert.ok(text.includes(line) && page.includes(line), line);
  }
  const reuse = text.slice(text.indexOf("== pidreuse\n") + 12, text.indexOf("\npid_max here"));
  assert.ok(page.includes(reuse), reuse);
  assert.ok(page.includes(twoMaps(text).before.handler));
  assert.match(text, /plain: Alarm clock\nhandler: Alarm clock\nignore: still asleep\n/);
});

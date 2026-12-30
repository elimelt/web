// The drawn paths against the recorded answers, the recordings against a second version of the toy's rules,
// and what the text says about the figure and the test run.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { apart, CASES, lanes, parse, recorded, VERSIONS, type Case, type Version } from "./model.ts";
import { paths, render } from "./render.ts";

const cases = Object.keys(CASES) as Case[];
const versions = Object.keys(VERSIONS) as Version[];
const folder = new URL("../../../../../../../content/systems/security/red-and-blue/broken-access-control-experiments/", import.meta.url);
const saved = (name: string) => readFileSync(new URL(name, folder), "utf8");

test("the recorded answers follow from who asks, from where, and for what", () => {
  const owner: Record<string, string> = { "invoices/1041": "wren" };
  for (const c of cases) for (const v of versions) for (const r of recorded(c, v)) {
    const [verb, thing] = r.do.split(" ");
    const right = verb === "read" ? owner[thing] === r.who : r.from === "same-origin" && !thing.startsWith("inside/");
    assert.equal(r.status === 200, v === "first" || right, `${c}/${v} ${r.do}`);
  }
});

test("as first written, the two requests can't be told apart by what is asked of them", () => {
  for (const c of cases) {
    const two = lanes(c, "first");
    assert.deepEqual(two.map((l) => [l.status, l.check.said, l.onward]), [[200, null, two[0].onward], [200, null, two[0].onward]]);
  }
});

test("mended, the rightful request still gets through and the borrowed one stops at the check", () => {
  for (const c of cases) {
    const [rightful, borrowed] = lanes(c, "mended");
    assert.deepEqual([rightful.status, rightful.check.said], [200, "yes"]);
    assert.deepEqual([borrowed.status, borrowed.check.said], [c === "invoice" ? 404 : 403, "no"]);
    assert.ok(!paths(`${c}/mended`).includes("Nobody asks"));
    assert.equal(paths(`${c}/mended`).match(/never reached/g)?.length, 1);
  }
});

test("rows are reached with the service's right at first, and with the asker's once mended", () => {
  for (const c of ["invoice", "payout"] as const) {
    for (const l of lanes(c, "first")) assert.equal(l.onward.right, "service");
    for (const l of lanes(c, "mended")) assert.equal(l.onward.right, "visitor");
  }
});

test("only another site's page starts without a right, and gets wren's from the browser", () => {
  for (const c of cases) for (const v of versions) lanes(c, v).forEach((l, i) => {
    const stranger = recorded(c, v)[i].from === "cross-site";
    assert.equal(l.sender.right, stranger ? "none" : "visitor");
    assert.equal(l.carried.right, "visitor");
    assert.equal(l.carried.text.endsWith("the browser adds"), stranger);
  });
});

test("the words that differ are marked, and nothing else", () => {
  assert.deepEqual(apart("wren, on the page", "odile, on the page"), ["", "wren,", "on the page"]);
  assert.deepEqual(apart("add-logo a", "add-logo b"), ["add-logo", "a", ""]);
  assert.deepEqual(apart("same words", "same words"), ["same words", "", ""]);
  assert.deepEqual(apart("a a", "a"), ["a", "a", ""]);
  for (const c of cases) {
    const [one, two] = lanes(c, "first");
    assert.equal(one.sender.text !== two.sender.text || one.request !== two.request, true);
    assert.equal(paths(`${c}/first`).match(/<mark>/g)?.length, c === "payout" ? 4 : 2);
  }
});

test("every state draws two whole columns", () => {
  for (const c of cases) for (const v of versions) {
    const html = render(`${c}/${v}`, "x");
    assert.equal(html.match(/<td/g)?.length, 14);
    assert.ok(!html.includes("undefined"));
  }
  assert.equal(parse("invoice"), null);
  assert.equal(parse("toString/first"), null);
});

test("what the text says about the runs", () => {
  const cross = saved("cross.txt");
  for (const line of ["first.py: 38 wrong answers of 90", "mended.py: 0 wrong answers of 90", "without the owner check: 18", "without the page check: 10", "without the place check: 2", "stopped by two checks at once: 8", "with archive listed as a look: 6"]) assert.ok(cross.includes(line), line);
  assert.equal(cross.match(/^ {2}(wren|odile|nobody) /gm)?.length, 38);
  const trail = saved("trail.txt");
  assert.ok(trail.includes("p17: distinct owners 40, 0 refused") && trail.includes("p17: distinct owners 1, 58 refused"));
  assert.ok(trail.includes("the other 39: distinct owners 1 each at most, 0 refused"));
});

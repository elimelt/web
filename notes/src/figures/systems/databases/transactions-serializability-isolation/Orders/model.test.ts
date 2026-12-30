import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { KINDS, LEVELS, ORDERS, decode, edges, failed, run, verdict, type Kind, type Run } from "./model.ts";
import { detailHtml, gridHtml } from "./render.ts";

const raw = JSON.parse(readFileSync(new URL("../../../../../../content/systems/databases/isolation-experiments/orders.json", import.meta.url), "utf8"));
const all = function* () {
  for (const kind of KINDS) for (const lock of [false, true]) for (const level of LEVELS) for (let o = 0; o < 20; o++) yield { kind, lock, level: level.id, o, r: run(kind, lock, level.id, o) };
};

/** Whether the result breaks the program's rule, read off the final rows alone. */
function broken(kind: Kind, r: Run): boolean {
  const f = Object.fromEntries(r.final);
  if (kind === "oncall") return f.alice + f.bob === 0;
  if (kind === "counter") return f.n - 100 !== (failed(r) ? 1 : 2);
  if (kind === "booking") return r.final.length > 1;
  const reads = r.steps.filter((s) => s.who === "B" && s.rows).map((s) => Number(s.rows![0]));
  return failed(r) !== "B" && reads[0] + reads[1] !== 100;
}

test("the twenty orders are all ways to merge three steps with three", () => {
  assert.equal(new Set(ORDERS).size, 20);
  for (const o of ORDERS) assert.equal([...o].sort().join(""), "AAABBB");
});

test("the packed runs say what the servers said", () => {
  for (const { kind, lock, level, o, r } of all()) {
    const theirs = raw.runs[`${kind}${lock ? "+lock" : ""}/${level}`][o];
    assert.deepEqual(r.final.map(([k, v]) => [k, v]), theirs.final);
    r.steps.forEach((s, i) => {
      const t = theirs.steps[i];
      assert.equal(s.who, t.who);
      assert.equal(s.waited, t.waited);
      assert.equal(s.until, t.until);
      assert.equal(s.error, t.error);
      assert.deepEqual(s.rows, t.rows?.map(String));
    });
  }
});

test("a circle of who came first is exactly a wrong result, in all 1,120 runs", () => {
  let n = 0;
  for (const { kind, lock, level, o, r } of all()) {
    assert.equal(verdict(kind, r) === "wrong", broken(kind, r), `${kind} ${lock} ${level} ${ORDERS[o]}`);
    n++;
  }
  assert.equal(n, 1120);
});

test("without a circle, running the two one after the other in that direction reads the same", () => {
  for (const { kind, lock, level, r } of all()) {
    if (verdict(kind, r) === "wrong" || failed(r)) continue;
    const first = edges(kind, r)[0]?.first ?? "A";
    const serial = run(kind, lock, level, ORDERS.indexOf(first === "A" ? "AAABBB" : "BBBAAA"));
    const reads = (x: Run, w: string) => x.steps.filter((s) => s.who === w).map((s) => s.rows);
    for (const w of "AB") assert.deepEqual(reads(r, w), reads(serial, w));
    assert.deepEqual(r.final, serial.final);
  }
});

const wrong = (kind: Kind, lock = false) => LEVELS.map((l) => ORDERS.filter((_, o) => verdict(kind, run(kind, lock, l.id, o)) === "wrong").length);

test("the counts the text gives", () => {
  assert.deepEqual(wrong("oncall"), [18, 18, 0, 12, 18, 18, 0]);
  assert.deepEqual(wrong("counter"), [18, 0, 0, 12, 18, 18, 0]);
  assert.deepEqual(wrong("transfer"), [3, 0, 0, 6, 3, 0, 0]);
  assert.deepEqual(wrong("booking"), [18, 18, 0, 12, 18, 18, 0]);
  assert.deepEqual(wrong("oncall", true), [0, 0, 0, 0, 0, 0, 0]);
  assert.deepEqual(wrong("counter", true), [0, 0, 0, 0, 0, 0, 0]);
  assert.deepEqual(wrong("booking", true), [18, 18, 0, 12, 12, 0, 0]);
  const quoted = (key: string) => raw.runs[key] as { steps: { error?: string; waited: boolean }[]; final: [string, number][] }[];
  for (const db of ["pg", "mysql"]) {
    assert.ok(quoted(`counter+atomic/${db}/READ COMMITTED`).every((r) => r.final[0][1] === 102 && r.steps.every((s) => !s.error)));
    assert.ok(quoted(`booking+unique/${db}/READ COMMITTED`).every((r) => r.final.length === 1));
  }
});

test("the reader waits without a failure in six orders of MySQL's serializable, and one fails in twelve", () => {
  const vs = ORDERS.map((_, o) => verdict("oncall", run("oncall", false, "mysql/SERIALIZABLE", o)));
  assert.deepEqual([vs.filter((v) => v === "waited").length, vs.filter((v) => v === "failed").length], [6, 12]);
  ORDERS.forEach((order, o) => assert.equal(vs[o] === "failed", /^(AB|BA)/.test(order)));
  for (const level of ["pg/REPEATABLE READ", "pg/SERIALIZABLE"])
    assert.equal(ORDERS.filter((_, o) => failed(run("oncall", true, level, o))).length, 18);
});

test("read uncommitted gets six more orders right, where one reads between the other's update and commit", () => {
  const right = (level: string) => ORDERS.filter((_, o) => verdict("oncall", run("oncall", false, level, o)) !== "wrong");
  const more = right("mysql/READ UNCOMMITTED").filter((o) => !right("mysql/READ COMMITTED").includes(o));
  assert.deepEqual(more, ["AABABB", "AABBAB", "AABBBA", "BBAAAB", "BBAABA", "BBABAA"]);
});

test("every state draws", () => {
  for (const kind of KINDS) for (const lock of [false, true]) for (let level = 0; level < 7; level++) {
    const g = gridHtml({ kind, lock, level, order: 0 });
    assert.equal(g.match(/data-l=/g)!.length, 140);
    for (let order = 0; order < 20; order++) assert.doesNotMatch(detailHtml({ kind, lock, level, order }), /undefined|NaN/);
  }
  assert.throws(() => decode("AAABBB", "q w c r w c|"));
});

test("every phrase in the text leads to a run that shows what it says", () => {
  const text = readFileSync(new URL("../../../../../../content/systems/databases/transactions-serializability-isolation.mdx", import.meta.url), "utf8");
  const seen = [...text.matchAll(/<Try on="orders" do="([^"]+)">([^<]+)</g)].map(([, to, words]) => {
    const [program, level, order] = to.split(" ");
    const [kind, lock] = program.split("+");
    const r = run(kind as Kind, lock === "lock", LEVELS[Number(level)].id, ORDERS.indexOf(order));
    return `${words}: ${verdict(kind as Kind, r)}`;
  });
  assert.deepEqual(seen, [
    "six more orders right: right",
    "fails one transaction in all 18 overlapping orders: failed",
    "loses an increment in all 18: wrong",
    "read *a* before the transfer and *b* after it: wrong",
    "transfer, MySQL read uncommitted: wrong",
    "transfer, read committed: wrong",
    "counter, read committed: wrong",
    "doctors, repeatable read: wrong",
    "booking, repeatable read: wrong",
    "fails one transaction: failed",
    "the reader waits: waited",
    "the doctors: waited",
    "the counter: waited",
    "it fails after waiting: failed",
    "the booking: wrong",
    "one of them fails: failed",
  ]);
});

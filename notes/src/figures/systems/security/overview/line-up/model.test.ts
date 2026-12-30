// The rules in model.ts against what Linux answered, and every claim the text
// makes about a state of the figure.

import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { cpSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";
import { CASES, COMMANDS, ROWS, SUSPECTS, another, ask, behind, fix, fixed, indexOf, needed, open, refuser, started, suspects } from "./model.ts";
import { boardHtml, render, verdictHtml } from "./render.ts";

const files = path.resolve(import.meta.dirname, "../../../../../../content/systems/security/overview-experiments");
const MESSAGE = { filter: "Operation not permitted", dir: "Permission denied", name: "No such file or directory", mode: "Permission denied", landlock: "Permission denied" };
const left = (r: ReturnType<typeof open>, who: string | null) => r.possible.filter((i) => refuser(ROWS[i]) === who).length;

test("the figure's answers are the recorded ones", () => {
  const lines = readFileSync(path.join(files, "answers.jsonl"), "utf8").trim().split("\n");
  assert.deepEqual(ROWS, lines.map((l) => JSON.parse(l)));
  assert.equal(new Set(ROWS.map(indexOf)).size, 72);
});

test("the rules give the message Linux gave in all 72 setups", () => {
  for (const r of ROWS) {
    const who = refuser(r);
    assert.equal(r.cat, who ? MESSAGE[who] : "hello", JSON.stringify(r));
  }
});

test("the counts in the text", () => {
  const n = (who: string | null) => ROWS.filter((r) => refuser(r) === who).length;
  assert.deepEqual([...SUSPECTS, null].map(n), [36, 6, 10, 2, 9, 9]);
  assert.equal(open(CASES[0]).possible.length, 17);
  assert.equal(open(CASES[2]).possible.length, 36);
});

test("refused although stat shows 644 leaves only Landlock", () => {
  const fits = ROWS.filter((r) => r.cat === "Permission denied" && r.stat_f === "644");
  assert.equal(fits.length, 5);
  assert.deepEqual([...new Set(fits.map(refuser))], ["landlock"]);
});

test("stat refused too leaves only the directory; stat 600 leaves two", () => {
  const who = (stat: string) => [...new Set(ROWS.filter((r) => r.cat === "Permission denied" && r.stat_f === stat).map(refuser))].sort();
  assert.deepEqual(who("Permission denied"), ["dir"]);
  assert.deepEqual(who("600"), ["landlock", "mode"]);
});

test("the first case: the mode, and then the same message from Landlock", () => {
  let c = ask(ask(open(CASES[0]), "stat_f"), "status");
  assert.deepEqual(suspects(c.possible), ["mode"]);
  assert.deepEqual(new Set(behind(c.possible, "mode")), new Set([null, "landlock"]));
  c = fix(c, "mode");
  assert.equal(c.log.at(-1)!.answer, "Permission denied");
  assert.deepEqual(suspects(c.possible), ["landlock"]);
  c = fix(c, "landlock");
  assert.equal(c.log.at(-1)!.answer, "hello");
  assert.match(verdictHtml(c), /after 2 repairs/);
});

test("the figure starts with the second refusal of the first case", () => {
  assert.deepEqual(suspects(started().possible), ["landlock"]);
  assert.match(verdictHtml(started()), /Refused by Landlock.*No other check/);
});

test("the third case goes through three messages", () => {
  let c = open(CASES[2]);
  const said = [c.log[0].answer];
  for (const s of ["filter", "dir", "name"] as const) said.push((c = fix(c, s)).log.at(-1)!.answer);
  assert.deepEqual(said, ["Operation not permitted", "Permission denied", "No such file or directory", "hello"]);
});

test("needed is the fewest repairs, tried in every combination", () => {
  for (const r of ROWS) {
    let best = 9;
    for (let m = 0; m < 1 << SUSPECTS.length; m++) {
      const chosen = SUSPECTS.filter((_, i) => (m >> i) & 1);
      if (!refuser(chosen.reduce(fixed, r))) best = Math.min(best, chosen.length);
    }
    assert.equal(needed(indexOf(r)), best);
  }
  let c = open(CASES[0]);
  for (const s of ["dir", "filter", "mode", "landlock"] as const) c = fix(c, s);
  assert.match(verdictHtml(c), /after 4 repairs. Two would have been enough/);
});

test("behind a filter no command tells whether there is a Landlock box", () => {
  for (const r of ROWS.filter((r) => r.filter && r.landlock)) {
    const without = ROWS[indexOf({ ...r, landlock: 0 })];
    for (const k of COMMANDS) assert.equal(r[k], without[k]);
  }
});

test("a plain user can't learn whether f exists in a closed directory", () => {
  const rows = ROWS.filter((r) => r.caller === "user" && r.dir === "0700");
  for (const r of rows) {
    const other = ROWS[indexOf({ ...r, file: "missing" })];
    for (const k of COMMANDS) assert.equal(r[k], other[k]);
  }
});

test("root in a Landlock box is told that a missing file is missing", () => {
  for (const r of ROWS.filter((r) => r.caller === "root" && r.landlock && !r.filter)) {
    assert.equal(r.cat, r.file === "missing" ? "No such file or directory" : "Permission denied");
  }
});

test("the hidden setup always stays among those that fit, whatever is pressed", () => {
  let seed = 7;
  const random = () => ((seed = (seed * 48271) % 2147483647) / 2147483647);
  for (let n = 0; n < 400; n++) {
    let c = open(another(random));
    for (let k = 0; k < 12; k++) {
      const all = [...COMMANDS, ...SUSPECTS];
      const pick = all[Math.floor(random() * all.length)];
      c = (SUSPECTS as string[]).includes(pick) ? fix(c, pick as never) : ask(c, pick as never);
      assert.ok(c.possible.includes(c.truth));
      assert.doesNotMatch(verdictHtml(c) + boardHtml(c, true), /undefined|NaN|null/);
    }
    for (const s of SUSPECTS) c = fix(c, s);
    assert.equal(left(c, null), c.possible.length);
  }
  assert.match(render(), /Permission denied/);
});

test("reopen.sh prints what the page prints", { skip: process.platform !== "linux" }, () => {
  const dir = mkdtempSync(path.join(tmpdir(), "reopen-"));
  try {
    cpSync(path.join(files, "reopen.sh"), path.join(dir, "reopen.sh"));
    const root = process.getuid!() === 0;
    if (root) execFileSync("chown", ["1000:1000", dir]);
    const drop = root ? ["setpriv", "--reuid", "1000", "--regid", "1000", "--clear-groups"] : [];
    const [cmd, ...args] = [...drop, "sh", "-c", "LC_ALL=C sh reopen.sh 2>&1; true"];
    const out = execFileSync(cmd, args, { cwd: dir, encoding: "utf8" });
    assert.equal(out, "hello\ncat: f: Permission denied\ncat: /dev/fd/3: Permission denied\n");
  } finally {
    rmSync(dir, { recursive: true });
  }
});

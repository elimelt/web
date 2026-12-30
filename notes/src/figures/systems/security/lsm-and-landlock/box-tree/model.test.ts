// The rule that Landlock's documentation gives, against 2,592 recorded runs; and what the text says about them.
import assert from "node:assert/strict";
import { test } from "node:test";
import { every, folders, grants, may, press, run, valid } from "./model.ts";

const all = every();
const RIGHT = "Tue 09:30, total 7";
const HOME = "/home/rosa";

test("adding up the rules above a file predicts every recorded run", () => {
  assert.equal(all.length, 2592);
  for (const p of all) {
    const r = run(p);
    const started = may(p, "/usr/bin/python3") !== "-" && may(p, "/usr/lib/x") !== "-";
    const script = may(p, `${HOME}/report/report.py`);
    const says = r.says.join("\n");
    if (!started) assert.match(says, /^\/usr\/bin\/python3: Permission denied$/, p);
    else if (script === "-") assert.match(says, /can't open file .*report\.py/, p);
    else if (may(p, `${HOME}/report/out/report.txt`) !== "w") assert.match(says, /PermissionError.*out\/report\.txt/, p);
    else assert.equal(r.report, may(p, "/usr/share/zoneinfo/Europe/Paris") === "-" ? "Tue 08:30, total 7" : RIGHT, p);
    if (started) {
      assert.equal(r.key, may(p, `${HOME}/.ssh/id_ed25519`) !== "-", p);
      assert.equal(r.data, may(p, `${HOME}/report/data.csv`) === "w", p);
    }
  }
});

test("what the text says", () => {
  const right = all.filter((p) => run(p).report === RIGHT);
  assert.equal(right.length, 1796);
  assert.equal(right.filter((p) => !run(p).key).length, 72);
  assert.equal(right.filter((p) => !run(p).key && !run(p).data).length, 18);
  // The fewest rules that do all three.
  const least = right.filter((p) => !run(p).key && !run(p).data && grants(p).length === 3);
  assert.deepEqual(least.map(grants), [["r:/usr", "r:/home/rosa/report", "rw:/home/rosa/report/out"]]);
  assert.equal(right.filter((p) => !run(p).key && !run(p).data && grants(p).length < 3).length, 0);
  // /etc makes no difference to anything, though the script looks up /etc/localtime.
  const etc = folders.indexOf("/etc");
  for (const p of all) assert.deepEqual(run(p), run(p.slice(0, etc) + "-" + p.slice(etc + 1)));
  // The states the text sets.
  assert.deepEqual([run("r------w-").key, run("r------w-").report], [true, RIGHT]);
  assert.equal(run("--rr---rw").report, "Tue 08:30, total 7");
  assert.equal(run("--rr---rw").exit, 0);
});

test("pressing goes round", () => {
  assert.equal(press("r------w-", 0), "w------w-");
  assert.equal(press("w------w-", 0), "-------w-");
  assert.equal(press("---------", 1), "-r-------");
  assert.equal(press("-r-------", 1), "---------");
  assert.ok(!valid("-w-------") && !valid("r") && valid("---------"));
});

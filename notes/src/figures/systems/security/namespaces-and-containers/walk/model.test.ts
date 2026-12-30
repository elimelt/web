import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { ask, caller, CALLERS, NAMESPACES, type Ns } from "./model.ts";

const dir = new URL("../../../../../../content/systems/security/namespaces-and-containers-experiments/", import.meta.url);
const recorded: { test: string; subject: string; target: string; errno: number }[] = readFileSync(new URL("nscap.jsonl", dir), "utf8").trim().split("\n").map((l) => JSON.parse(l));

test("the answers are those setns gave on Linux 6.18", () => {
  let checked = 0;
  for (const c of CALLERS)
    for (const [key, ns] of Object.entries(NAMESPACES)) {
      const r = recorded.find((x) => x.test === "setns" && x.subject === c.recorded && x.target === ns.recorded);
      // setns won't join the caller's own namespace, whatever its capabilities
      if (!r || r.errno === 22) continue;
      assert.equal(ask(c, key as Ns).yes, r.errno === 0, `${c.recorded} to ${ns.recorded}`);
      checked++;
    }
  assert.equal(checked, 18);
});

test("nobody inside a namespace has power over the host", () => {
  for (const c of CALLERS.filter((x) => x.ns !== "host")) assert.equal(ask(c, "host").yes, false);
});

test("what the text says of the figure", () => {
  const yes = (key: string) => (Object.keys(NAMESPACES) as Ns[]).filter((n) => ask(caller(key), n).yes);
  assert.deepEqual(yes("you"), ["yours", "inner"]);
  assert.deepEqual(ask(caller("you"), "inner").path, ["inner", "yours"]);
  assert.deepEqual(yes("less"), ["theirs"]);
  assert.deepEqual(yes("theirroot"), ["theirs"]);
  // a walk that leaves the target and arrives at the caller's own ends at the host: the reason says so
  for (const c of CALLERS)
    for (const n of Object.keys(NAMESPACES) as Ns[]) {
      const a = ask(c, n);
      if (/goes out to the host/.test(a.why)) assert.ok(a.path.length > 1 && a.path.at(-1) === "host", `${c.key} ${n}`);
      if (/^the caller’s own/.test(a.why)) assert.deepEqual(a.path, [c.ns]);
    }
  assert.deepEqual(yes("root"), ["host", "yours", "inner", "theirs"]);
});

test("the printed walk.py agrees with the recording", () => {
  assert.match(execFileSync("python3", [fileURLToPath(new URL("walk.py", dir))], { encoding: "utf8" }), /^20 recorded results agree/);
});

import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import test from "node:test";

test("the printed watch loop stays level with a server that cuts its log", () => {
  const cwd = new URL("../../../../../../content/systems/kubernetes/api-server-and-etcd-experiments/", import.meta.url);
  const run = spawnSync("python3", ["-B", "follow_test.py"], { cwd, encoding: "utf8" });
  assert.equal(run.status, 0, run.stderr);
});

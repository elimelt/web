import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

test("tablet.py, printed on the page, matches a plain dict", () => {
  const file = fileURLToPath(new URL("../../../../../../../content/systems/distributed-systems/case-studies/bigtable-experiments/tablet.py", import.meta.url));
  assert.match(execFileSync("python3", [file], { encoding: "utf8" }), /every read matched/);
});

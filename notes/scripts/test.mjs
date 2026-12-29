// Runs the figures' and the site's tests. `npm test -- ml/nlp` runs those under one path.
import { globSync } from "node:fs";
import { spawnSync } from "node:child_process";

const under = process.argv[2]?.replace(/\/$/, "");
const files = globSync("src/**/*.test.ts").filter((f) => !under || f.includes(under));
if (!files.length) {
  console.log(under ? `no tests under ${under}` : "no tests");
  process.exit(under ? 1 : 0);
}
const run = spawnSync(process.execPath, ["--test", "--test-reporter=dot", ...files], { stdio: "inherit" });
process.exit(run.status ?? 1);

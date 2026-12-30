// node make-runs.ts <settings-3.txt> : writes runs.json. The lengths and counts
// of all 165 settings come from the Go search; the run to draw is found here.
// node make-runs.ts <settings-3.txt> check : repeats the search in TypeScript
// for every setting with fewer than 400,000 states and compares.
import { readFileSync, writeFileSync } from "node:fs";
import { keyOf, type Rules } from "./model.ts";
import { drawing, search } from "./search.ts";

const out: Record<string, { length: number | null; states: number; run: string }> = {};
let checked = 0;
for (const line of readFileSync(process.argv[2], "utf8").trim().split("\n")) {
  const [wait, value, refuse, report, need, steps, count] = line.split(" ");
  const r = { wait: Number(wait), value, refuse, report, need: Number(need) } as Rules;
  const length = steps === "none" ? null : Number(steps);
  const states = Number(count);
  if (process.argv[3] !== "check") out[keyOf(r)] = { length, states, run: drawing(r, length).join(" ") };
  else if (states < 400_000) {
    const f = search(r);
    if (f.length !== length || f.states !== states) throw new Error(`${line}: ${JSON.stringify(f)}`);
    checked++;
  }
}
if (checked) console.log(`${checked} settings agree with the Go search`);
else {
  const lines = Object.entries(out).map(([k, v]) => ` ${JSON.stringify(k)}: ${JSON.stringify(v)}`);
  writeFileSync(new URL("./runs.json", import.meta.url), `{\n${lines.join(",\n")}\n}\n`);
}

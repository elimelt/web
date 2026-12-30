// The table of exits in the text, against KVM's own counts.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

const note = new URL("../../../../../../content/systems/operating-systems/virtualization/", import.meta.url);
const read = (f: string) => readFileSync(new URL(f, note), "utf8");
/** Exits between two marks that belong to translation: faults, invlpg and the guest's root register. */
function exits(file: string, mark: number): number {
  let n = 0;
  for (const [, m, why, c] of read(`memory-experiments/exits/${file}.txt`).matchAll(/^X +(\d+) (\S+) (\d+)\s*$/gm))
    if (Number(m) === mark && ["npf", "PF_excp", "invlpg", "write_cr3", "read_cr3"].includes(why)) n += Number(c);
  return n;
}

test("the table is what was counted", () => {
  const say = (n: number) => n.toLocaleString("en-US");
  const rows = [...read("memory.mdx").matchAll(/^\| (touch|change|fork|start) .*?\| (.+?) \| (.+?) \|$/gm)].map((m) => [m[1], m[2], m[3]]);
  const both = (kind: string) => [1, 2].map((r) => exits(`starts-${kind}-${r}`, 1)).sort((a, b) => a - b).map(say).join(" to ");
  assert.deepEqual(rows, [
    ["touch", ...["two-tables", "shadow"].map((k) => say(exits(`ops-${k}`, 17)))],
    ["change", ...["two-tables", "shadow"].map((k) => say(exits(`ops-${k}`, 19)))],
    ["fork", ...["two-tables", "shadow"].map((k) => say(exits(`ops-${k}`, 23)))],
    ["start", both("two-tables"), both("shadow")],
  ]);
});

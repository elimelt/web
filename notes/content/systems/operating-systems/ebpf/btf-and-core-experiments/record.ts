// Joins cases.json, the compiler's sizes and contest.c's results into the
// file the figure's test reads. Usage: node record.ts DIR
import { readFileSync, writeFileSync } from "node:fs";

const read = (f: string) => readFileSync(`${process.argv[2]}/${f}`, "utf8").trim();
const sizes = read("sizes.txt").split("\n").map(Number);
const results = read("results.jsonl").split("\n").map((l) => JSON.parse(l));
const cases = (JSON.parse(read("cases.json")) as { source: string; perTick: string }[]).map((c, i) => {
  const { plain, careful } = results[i];
  return { ...c, size: sizes[i], plain: plain.loads ? [...plain.patched, plain.read] : null, careful: careful.loads ? [...careful.patched, careful.read] : null };
});
const out = new URL("../../../../../src/figures/systems/operating-systems/ebpf/btf-and-core/contest/played.json", import.meta.url);
writeFileSync(out, `[\n${cases.map((c) => JSON.stringify(c)).join(",\n")}\n]\n`);

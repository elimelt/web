// Runs every table row of the note and every .sv file here.
//   node run.ts        needs iverilog, verilator and yosys on the path
// Writes results.json (one entry per row) and out/*.txt (what each file printed).
import { execFileSync, spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { rows, same, type Printed } from "./rows.ts";

const here = import.meta.dirname;
const tmp = mkdtempSync(path.join(tmpdir(), "rows-"));
const all = rows(readFileSync(path.join(here, "../verilog-review.mdx"), "utf8"));

// One module per row, so that no row sees what another one assigned.
const modules = all.map(({ decl, code }, i) => {
  const statement = code.endsWith(";");
  const e = statement ? code.slice(0, code.indexOf(" = ")) : code;
  return `module r${i};\n${decl}
  initial begin #${i + 1};
    ${statement ? code : ""}
    $display("${i} %0d %b %0d", $bits(${e}), ${e}, ${e});
  end\nendmodule`;
});
const top = `module top; ${all.map((_, i) => `r${i} m${i}();`).join(" ")} initial #${all.length + 9} $finish(0); endmodule`;
const sv = path.join(tmp, "rows.sv");
writeFileSync(sv, [...modules, top].join("\n"));

const read = (text: string) => {
  const got: Printed[] = [];
  for (const [, i, bits, bin, dec] of text.matchAll(/^(\d+) (\d+) ([01xz]+) (\S+)$/gm)) got[Number(i)] = { bits: Number(bits), bin, dec };
  return got;
};
execFileSync("iverilog", ["-g2012", "-s", "top", "-o", `${tmp}/rows.vvp`, sv]);
const icarus = read(execFileSync("vvp", ["-n", `${tmp}/rows.vvp`], { encoding: "utf8" }));
execFileSync("verilator", ["--binary", "--timing", "-j", "1", "-Wno-fatal", "-Wno-lint", "-Wno-style", "--top-module", "top", "--Mdir", `${tmp}/v`, sv], { stdio: "pipe" });
const verilator = read(execFileSync(`${tmp}/v/Vtop`, { encoding: "utf8" }));

// Verilator has no x, so rows that print one can't be compared.
let bad = 0;
const results = all.map(({ code, value }, i) => {
  const hasX = /x/.test(icarus[i].bin) || /'b[01]*x/.test(code);
  const agrees = hasX ? null : verilator[i].bin === icarus[i].bin && verilator[i].bits === icarus[i].bits;
  if (!same(value, icarus[i])) { bad++; console.log(`WRONG ON THE PAGE  ${code}  says ${value}, prints`, icarus[i]); }
  if (agrees === false) console.log(`verilator differs  ${code}`, icarus[i], verilator[i]);
  return { code, ...icarus[i], verilator: agrees };
});
const version = (cmd: string, arg: string) => spawnSync(cmd, [arg], { encoding: "utf8" }).stdout.split("\n")[0];
writeFileSync(path.join(here, "results.json"), JSON.stringify({ icarus: version("iverilog", "-V"), verilator: version("verilator", "--version"), rows: results }, null, 1).replace(/\n {3}/g, " ").replace(/\n {2}\}/g, " }") + "\n");
console.log(`${all.length} snippets, ${bad} wrong, ${results.filter((r) => r.verilator).length} agree with Verilator`);

mkdirSync(path.join(here, "out"), { recursive: true });
const save = (name: string, text: string) => writeFileSync(path.join(here, "out", `${name}.txt`), text);
for (const [name, topModule, ...files] of [
  ["detect11", "detect11_tb", "detect11.sv"],
  ["moore_mealy", "trace", "detect11.sv", "moore_mealy.sv"],
  ["clock_start", "clock_start", "detect11.sv", "clock_start.sv"],
  ["counter", "counter_tb", "counter.sv"],
  ["blocks", "blocks", "blocks.sv"],
]) {
  execFileSync("iverilog", ["-g2012", "-s", topModule, "-o", `${tmp}/t`, ...files.map((f) => path.join(here, f))], { stdio: "pipe" });
  save(name, execFileSync("vvp", ["-n", `${tmp}/t`], { cwd: here, encoding: "utf8" }).replaceAll(`${here}/`, ""));
}

// What three tools say about code that is wrong on purpose.
const say = (cmd: string, args: string[]) => {
  const r = spawnSync(cmd, args, { cwd: path.join(here, "broken"), encoding: "utf8" });
  const lines = (r.stdout + r.stderr).split("\n").filter((l) => /error|warning/i.test(l) && !/error\(s\)|Exiting|failed/.test(l));
  return `  ${cmd}: ${lines[0] ?? "nothing"}`;
};
save("broken", readdirSync(path.join(here, "broken")).map((f) => [f,
  say("iverilog", ["-g2012", "-o", `${tmp}/b`, f]),
  say("verilator", ["--lint-only", "--timing", "-Wall", "-Wno-DECLFILENAME", f]),
  say("yosys", ["-q", "-p", `read_verilog -sv ${f}; hierarchy -auto-top; proc`]),
].join("\n")).join("\n") + "\n");
process.exit(bad ? 1 : 0);

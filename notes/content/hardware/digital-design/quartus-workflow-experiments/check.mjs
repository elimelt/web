// node check.mjs: runs Lab 2 and each file in mistakes/ through Icarus Verilog
// (in ModelSim's place) and Yosys (in Quartus's), and writes results.json.
import { execFileSync, spawnSync } from "node:child_process";
import { mkdtempSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";

const here = import.meta.dirname;
const labs = path.join(here, "../labs");
const tmp = mkdtempSync(path.join(os.tmpdir(), "bench-"));
const version = (cmd, flag) => execFileSync(cmd, [flag], { encoding: "utf8" }).split("\n")[0];

function simulate(top, files) {
  const out = path.join(tmp, top);
  const c = spawnSync("iverilog", ["-g2012", "-s", top, "-o", out, ...files], { encoding: "utf8" });
  if (c.status !== 0) return { compiles: false, says: c.stderr.trim() };
  const r = spawnSync("vvp", ["-n", out], { encoding: "utf8" });
  return { compiles: true, says: (c.stderr + r.stdout).trim().split("\n").filter(Boolean) };
}

function synthesize(file) {
  const r = spawnSync("yosys", ["-p", `read_verilog -sv ${file}; synth -top m; check; stat`], { encoding: "utf8" });
  const text = r.stdout + r.stderr;
  const last = text.slice(text.lastIndexOf("Number of cells"));
  return {
    builds: r.status === 0,
    says: [...new Set(text.match(/^.*(?:Warning|ERROR): .*$/gm) ?? [])].map((s) => s.replace(/^\S*\/|\$\S+/g, "")),
    cells: r.status === 0 ? Object.fromEntries([...last.matchAll(/^\s+(\$_\w+_)\s+(\d+)/gm)].map((m) => [m[1], +m[2]])) : null,
  };
}

// Lab 2, watched at every setting of the switches.
const watch = path.join(tmp, "watch.sv");
writeFileSync(watch, `module watch; lab2_tb t(); initial #5 forever begin
  $display("%b %b %b %b", t.SW[7:0], t.dut.d1, t.dut.d2, t.LEDR); if (t.i == 255) $finish; #10; end endmodule`);
const lab = ["two.sv"].map((f) => path.join(here, f)).concat(path.join(labs, "lab2.sv"));
const rows = simulate("watch", [...lab, path.join(labs, "lab2_tb.sv"), watch]).says.filter((s) => /^[01]{8} /.test(s));
const at = (col) => rows.map((r) => r.split(" ")).filter((r) => r[col] === "1").map((r) => parseInt(r[0], 2));

const wrong = path.join(tmp, "wrong.sv");
writeFileSync(wrong, readFileSync(lab[1], "utf8").replace("d2 & d1", "d2 | d1"));
const bench = path.join(here, "lab2_check_tb.sv");

const result = {
  tools: [version("iverilog", "-V"), version("yosys", "-V")],
  lab2: {
    settings: rows.length, d1: at(1), d2: at(2),
    led0: rows.map((r) => r.split(" ")).filter((r) => r[3].endsWith("1")).map((r) => parseInt(r[0], 2)),
    others: [...new Set(rows.map((r) => r.split(" ")[3].slice(0, 9)))],
  },
  check: {
    right: simulate("lab2_check_tb", [...lab, bench]).says.length,
    withOr: simulate("lab2_check_tb", [lab[0], wrong, bench]).says.filter((s) => /wrong at/.test(s)).length,
  },
  mistakes: Object.fromEntries(readdirSync(path.join(here, "mistakes")).sort().map((f) => {
    const file = path.join(here, "mistakes", f);
    return [path.basename(f, ".sv"), { simulator: simulate("tb", [file]), synthesizer: synthesize(file) }];
  })),
};
writeFileSync(path.join(here, "results.json"), JSON.stringify(result, null, 1) + "\n");
console.log(JSON.stringify(result, null, 1));

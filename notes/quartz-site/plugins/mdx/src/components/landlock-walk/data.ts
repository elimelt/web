// Recorded on Linux 6.18.44 (Landlock ABI 7) beside the note, in
// lsm-and-landlock-experiments/: SCENARIOS is matrix.json (written by matrix.py):
// each scenario's layers as [handled rights, [[directory, rights], ...]] and the
// errno of open(2) for read and write on each file. Rights are the kernel's
// bits: execute 1, write_file 2, read_file 4. A directory not starting with "/"
// is relative to /tmp/ll, as in matrix.py.
// COST is the median ns per open+close over the 5 runs in results.jsonl
// (llbench.c, sweep.sh), computed offline as statistics.median per
// [depth, layers, rule position]: [depth, layers, rule, median ns, runs].
// The tests recompute both from the files.

export type Rule = [dir: string, rights: number];
export interface Scenario { name: string; layers: [handled: number, rules: Rule[]][]; results: Record<string, number | string> }

export const KERNEL = "Linux 6.18.44";
export const ROOT = "/tmp/ll";

export const SCENARIOS: Scenario[] = [
  {"name": "one layer, read beneath a", "layers": [[6, [["a", 4]]]], "results": {"a/f0:read": 0, "a/f0:write": 13, "a/b/c/f1:read": 0, "a/b/c/f1:write": 13, "a/x/f2:read": 0, "a/x/f2:write": 13, "y/f3:read": 13, "y/f3:write": 13}},
  {"name": "one layer, read beneath a and write beneath a/b", "layers": [[6, [["a", 4], ["a/b", 2]]]], "results": {"a/f0:read": 0, "a/f0:write": 13, "a/b/c/f1:read": 0, "a/b/c/f1:write": 0, "a/x/f2:read": 0, "a/x/f2:write": 13, "y/f3:read": 13, "y/f3:write": 13}},
  {"name": "two layers, read-write beneath a, then read beneath a/b", "layers": [[6, [["a", 6]]], [6, [["a/b", 4]]]], "results": {"a/f0:read": 13, "a/f0:write": 13, "a/b/c/f1:read": 0, "a/b/c/f1:write": 13, "a/x/f2:read": 13, "a/x/f2:write": 13, "y/f3:read": 13, "y/f3:write": 13}},
  {"name": "two layers handling different rights", "layers": [[4, [["a", 4]]], [2, [["y", 2]]]], "results": {"a/f0:read": 0, "a/f0:write": 13, "a/b/c/f1:read": 0, "a/b/c/f1:write": 13, "a/x/f2:read": 0, "a/x/f2:write": 13, "y/f3:read": 13, "y/f3:write": 0}},
  {"name": "one layer, read anywhere, write nowhere", "layers": [[7, [["/", 4]]]], "results": {"a/f0:read": 0, "a/f0:write": 13, "a/b/c/f1:read": 0, "a/b/c/f1:write": 13, "a/x/f2:read": 0, "a/x/f2:write": 13, "y/f3:read": 0, "y/f3:write": 13}},
  {"name": "one layer, a rule granting an unhandled right", "layers": [[4, [["a", 6]]]], "results": {"setup_error": "[Errno 22] add_rule a"}},
];

export const COST: [depth: number, layers: number, rule: "root" | "leaf", ns: number, runs: number][] = [
  [1, 0, "root", 731.9, 5],
  [1, 1, "leaf", 898.9, 5],
  [1, 1, "root", 962.6, 5],
  [1, 4, "leaf", 926.3, 5],
  [1, 4, "root", 996.8, 5],
  [1, 16, "leaf", 1180.5, 5],
  [1, 16, "root", 1275.6, 5],
  [4, 0, "root", 812.8, 5],
  [4, 1, "leaf", 944.2, 5],
  [4, 1, "root", 1142.9, 5],
  [4, 4, "leaf", 1019.2, 5],
  [4, 4, "root", 1141.4, 5],
  [4, 16, "leaf", 1273.8, 5],
  [4, 16, "root", 1388.2, 5],
  [16, 0, "root", 1105.0, 5],
  [16, 1, "leaf", 1298.2, 5],
  [16, 1, "root", 1731.7, 5],
  [16, 4, "leaf", 1339.3, 5],
  [16, 4, "root", 1799.3, 5],
  [16, 16, "leaf", 1594.6, 5],
  [16, 16, "root", 2078.8, 5],
  [64, 0, "root", 2403.8, 5],
  [64, 1, "leaf", 2634.3, 5],
  [64, 1, "root", 4480.4, 5],
  [64, 4, "leaf", 2645.0, 5],
  [64, 4, "root", 4511.7, 5],
  [64, 16, "leaf", 2797.5, 5],
  [64, 16, "root", 4667.9, 5],
];

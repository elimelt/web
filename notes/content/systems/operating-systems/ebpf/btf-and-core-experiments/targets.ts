// Writes the kernels for contest.c to play on: the figure's own states and
// random structs. Usage: node targets.ts DIR COUNT. For each it leaves
// N.c (the struct, for its BTF), and in fill.c the statements that fill the
// object, so the compiler and not the figure decides where each value goes.
import { mkdirSync, writeFileSync } from "node:fs";
import { STATES, leavesOf, play } from "../../../../../src/figures/systems/operating-systems/ebpf/btf-and-core/contest/model.ts";
import { structs } from "../../../../../src/figures/systems/operating-systems/ebpf/btf-and-core/contest/c.ts";

const [dir, count] = [process.argv[2], Number(process.argv[3])];
let seed = 1;
const next = (n: number): number => ((seed = (Math.imul(seed, 1103515245) + 12345) >>> 0), (seed >>> 8) % n);
const pick = <T>(xs: T[]): T => xs[next(xs.length)];

const INTS = ["char", "unsigned char", "short", "unsigned short", "int", "unsigned int", "long", "unsigned long", "unsigned long long", "signed char", "_Bool"];
const OTHERS = ["void *", "double", "float", "char *"];
let n = 0;
function member(depth: number): string {
  const name = `m${n++}`;
  const kind = next(12);
  if (kind < 5) return `${pick(INTS)} ${name};`;
  if (kind < 7) {
    const t = pick(INTS.slice(0, 10));
    const bits = /char/.test(t) ? 8 : /short/.test(t) ? 16 : /long/.test(t) ? 64 : 32;
    return `${t} ${next(6) ? name : ""} : ${1 + next(bits)};`;
  }
  if (kind < 8) return `${pick(OTHERS)}${name}`.replace(/([a-z])m/, "$1 m") + ";";
  if (kind < 10) return `${pick(["char", "short", "int", "long"])} ${name}[${1 + next(9)}];`;
  return depth < 3 ? group(depth + 1, next(2) ? name : "") : `int ${name};`;
}
function group(depth: number, name: string, extra = ""): string {
  const inner = Array.from({ length: 1 + next(3) }, () => member(depth));
  if (extra) inner.splice(next(inner.length + 1), 0, extra);
  return `${pick(["struct", "union"])} { ${inner.join(" ")} } ${name};`;
}
function utime(): string {
  const kind = next(20);
  if (kind < 5) return "unsigned long utime;";
  if (kind < 9) return `${pick(INTS)} utime;`;
  if (kind < 13) return `${pick(["unsigned long", "long"])} utime : ${20 + next(44)};`;
  if (kind < 15) return `${pick(["unsigned int", "int"])} utime : ${13 + next(19)};`;
  if (kind < 16) return `enum { A${n++}, B${n++} } utime;`;
  if (kind < 17) return `${pick(OTHERS)} utime;`;
  if (kind < 18) return "unsigned long utime[2];";
  if (kind < 19) return "struct { long sec; } utime;";
  return "unsigned long user_time;";
}
function random(): string {
  const members = Array.from({ length: 1 + next(6) }, () => member(0));
  const where = next(6);
  const field = where === 0 ? group(1, "", utime()) : where === 1 && !next(3) ? group(1, "times", utime()) : utime();
  members.splice(next(members.length + 1), 0, field);
  return `struct ${next(25) ? "task" : "task___v2"} { ${members.join(" ")} };`;
}

mkdirSync(dir, { recursive: true });
const cases = [
  ...Object.values(STATES).map((s) => ({ source: s.source, perTick: s.perTick })),
  ...Array.from({ length: count }, () => ({ source: random(), perTick: pick(["1", "1", "4000000"]) })),
];
let fill = "#include <stdio.h>\n#include <string.h>\n";
cases.forEach(({ source, perTick }, i) => {
  const task = structs(source).at(-1)!;
  writeFileSync(`${dir}/${i}.c`, `${source}\nstruct ${task.name} *x;\n`);
  const leaves = leavesOf(task, BigInt(perTick)).sort((a, b) => Number(a.isUtime) - Number(b.isUtime));
  const set = leaves.map((l) =>
    l.chars !== undefined ? `memset(t.${l.path}, 0, sizeof(t.${l.path})); memcpy(t.${l.path}, "${l.chars}", ${l.chars.length});`
    : l.type.kind === "float" ? `t.${l.path} = ${l.value === 0x3fc00000n || l.value === 0x3ff8000000000000n ? 1.5 : 0};`
    : l.type.kind === "ptr" ? `t.${l.path} = (void *)${l.value}ul;`
    : `t.${l.path} = ${l.value}ull;`);
  // The object is followed in memory by bytes that aren't its own.
  fill += `static void f${i}(void)\n{\n${source}\nunion { struct ${task.name} t; char all[8192]; } u; memset(&u, 0x5a, sizeof(u)); memset(&u.t, 0, sizeof(u.t));\n#define t u.t\n${set.join("\n")}\n#undef t\nFILE *f = fopen("${i}.bin", "wb"); fwrite(&u, 1, sizeof(u), f); fclose(f); printf("%zu\\n", sizeof(u.t));\n}\n`;
});
fill += `int main(void)\n{\n${cases.map((_, i) => `f${i}();`).join("\n")}\n}\n`;
writeFileSync(`${dir}/fill.c`, fill);
writeFileSync(`${dir}/cases.json`, JSON.stringify(cases));

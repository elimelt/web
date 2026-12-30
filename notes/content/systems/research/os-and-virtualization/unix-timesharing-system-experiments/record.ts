// Compiles every version of the shell with gcc, types the sessions to it under
// strace, and keeps the output and the system calls. Also writes sh.c, the
// last version with its #include lines, and runs the sums.
// usage: node record.ts    (gcc, strace, coreutils; about ten seconds)
import { execFileSync, spawn, spawnSync } from "node:child_process";
import { chmodSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { FILES, VERSIONS } from "../../../../../src/figures/systems/research/os-and-virtualization/unix-timesharing-system/toy-shell/versions.ts";
import { SESSIONS, SUMS } from "./sessions.ts";

const here = import.meta.dirname;
const INCLUDES = ["fcntl.h", "stdio.h", "string.h", "sys/wait.h", "unistd.h"].map((h) => `#include <${h}>\n`).join("");
const top = mkdtempSync(path.join(tmpdir(), "sh74-"));
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

function build(source: string, to: string): void {
  writeFileSync(`${to}.c`, source);
  execFileSync("gcc", ["-w", "-O1", "-o", to, `${to}.c`]);
}

export interface Trace { calls: [string, string, string][]; ran: string; kids: Trace[] }

const CALL = /^(\w+)\((.*)\)\s+= (-?\d+|\?)/;
function trace(dir: string, pid: number, main: boolean): Trace {
  const t: Trace = { calls: [], ran: "", kids: [] };
  let on = !main;
  // perror writes to a copy of descriptor 2, which it then closes.
  let copy = "";
  for (const l of readFileSync(path.join(dir, `t.${pid}`), "utf8").split("\n")) {
    const m = CALL.exec(l);
    if (!m) continue;
    const [, name, args, ret] = m;
    // A read that a dying child interrupted is made again.
    if (ret === "?" && name !== "exit_group") continue;
    const inSh = !t.ran || t.ran === "sh";
    // Between exec and main the loader opens and closes files of its own.
    if (!on && name === "write") on = true;
    if (!on) continue;
    const put = (n: string, a: string, r = ret) => inSh && t.calls.push([n, a, r]);
    const str = /"((?:[^"\\]|\\.)*)"/.exec(args)?.[0] ?? "";
    if (name === "clone" || name === "fork" || name === "vfork" || name === "clone3") {
      if (inSh) {
        t.kids.push(trace(dir, Number(ret), false));
        put("fork", "", "child");
      }
    } else if (name === "execve") {
      if (ret !== "0") continue;
      const file = path.basename(JSON.parse(str));
      put("exec", file, "");
      t.ran = file;
      if (file === "sh") on = false;
    } else if (name === "wait4") put("wait", "", Number(ret) > 0 ? "child" : ret);
    else if (name === "dup" && args === "2") copy = ret;
    else if (copy && args.split(",")[0] === copy) {
      if (name === "write") put("write", "2", str);
      else if (name === "close") copy = "";
    } else if (name === "read") put("read", args.split(",")[0], str);
    else if (name === "write") put("write", args.split(",")[0], str);
    else if (name === "openat" || name === "open") put("open", JSON.parse(str), ret);
    else if (name === "creat") put("creat", JSON.parse(str), ret);
    else if (name === "close" || name === "dup") put(name, args, ret);
    else if (name === "pipe2" || name === "pipe") put("pipe", "", args.replace(/[[\]]/g, "").split(",").slice(0, 2).map((s) => s.trim()).join(", "));
    else if (name === "chdir") put("chdir", JSON.parse(str), ret);
    else if (name === "exit_group") put("exit", "", "");
  }
  return t;
}

const out: { version: string; lines: string[]; output: string[]; trace: Trace }[] = [];
for (const [version, lines] of SESSIONS) {
  const work = path.join(top, version);
  const bin = path.join(work, "bin");
  const home = path.join(work, "home");
  const log = path.join(work, "log");
  for (const d of [bin, log, path.join(home, "src")]) mkdirSync(d, { recursive: true });
  for (const [f, data] of Object.entries(FILES)) writeFileSync(path.join(home, f), data);
  build(INCLUDES + VERSIONS[version] + "\n", path.join(bin, "sh"));
  chmodSync(path.join(bin, "sh"), 0o755);
  const child = spawn("strace", ["-ff", "-s", "4096", "-o", path.join(log, "t"), path.join(bin, "sh")], { cwd: home, env: { PATH: `${bin}:/usr/bin:/bin`, LC_ALL: "C" } });
  let text = "";
  child.stdout.on("data", (d) => (text += d));
  child.stderr.on("data", (d) => (text += d));
  const quiet = async () => {
    let was = -1;
    while (was !== text.length) {
      was = text.length;
      await wait(400);
    }
  };
  const output: string[] = [];
  await quiet();
  for (const l of lines) {
    text = "";
    child.stdin.write(`${l}\n`);
    await quiet();
    output.push(text.replaceAll(home, "/usr/ken"));
  }
  child.stdin.end();
  await new Promise((r) => child.on("close", r));
  const first = Math.min(...readdirSync(log).map((f) => Number(f.slice(2))));
  out.push({ version, lines, output, trace: trace(log, first, true) });
}

const sums = SUMS.map((s) => {
  build(`${INCLUDES}int main(void) { ${s} }\n`, path.join(top, "sum"));
  return spawnSync(path.join(top, "sum")).status;
});
const gcc = execFileSync("gcc", ["--version"], { encoding: "utf8" }).split("\n")[0];
writeFileSync(path.join(here, "recorded.json"), `{"made": ${JSON.stringify({ gcc, kernel: execFileSync("uname", ["-r"], { encoding: "utf8" }).trim() })},\n"sums": ${JSON.stringify(sums)},\n"sessions": [\n${out.map((o) => JSON.stringify(o)).join(",\n")}\n]}\n`);
writeFileSync(path.join(here, "sh.c"), `${INCLUDES}\n${VERSIONS.pipe}\n`);
rmSync(top, { recursive: true });

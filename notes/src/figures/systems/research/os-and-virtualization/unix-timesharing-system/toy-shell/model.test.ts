import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { SESSIONS, SUMS } from "../../../../../../../content/systems/research/os-and-virtualization/unix-timesharing-system-experiments/sessions.ts";
import { compile, CError } from "./cc.ts";
import { type Proc, Unix } from "./unix.ts";
import { can, FEATURES, play, type Session } from "./model.ts";
import { calls, note, render, tape } from "./render.ts";
import { added, FILES, VERSIONS } from "./versions.ts";

const dir = new URL("../../../../../../../content/systems/research/os-and-virtualization/unix-timesharing-system-experiments/", import.meta.url);
const read = (name: string) => readFileSync(new URL(name, dir), "utf8");

interface Trace { calls: [string, string, string][]; ran: string; kids: Trace[] }
const real: { sums: number[]; sessions: { version: string; lines: string[]; output: string[]; trace: Trace }[] } = JSON.parse(read("recorded.json"));

test("the C of the page gives gcc’s results", () => {
  const got = SUMS.map((s) => {
    const u = new Unix(compile(`int main(void) { ${s} }`), {});
    return u.shell.code;
  });
  assert.deepEqual(got, real.sums);
});

test("every version prints what the compiled one printed and makes the same calls", () => {
  assert.deepEqual(real.sessions.map((s) => [s.version, s.lines]), SESSIONS);
  for (const s of real.sessions) {
    const u = new Unix(compile(VERSIONS[s.version]), FILES);
    const seen = new Map<number, { p: Proc; calls: [string, string, string][] }>();
    // The shell drops a line's calls when the next one is typed, so collect them.
    const keep = () => {
      for (const p of u.procs) {
        const had = seen.get(p.pid) ?? { p, calls: [] };
        had.calls.push(...p.calls.map((c): [string, string, string] => [c.name, c.args, c.ret]));
        seen.set(p.pid, had);
      }
    };
    keep();
    s.lines.forEach((l, i) => {
      const was = u.screen.length;
      u.type(l);
      assert.equal(u.halted, "");
      assert.equal(u.screen.slice(was + l.length + 1), s.output[i], `${s.version}: ${l}`);
      keep();
    });
    const same = (t: Trace, pid: number, main: boolean): void => {
      const { p, calls } = seen.get(pid)!;
      const kids: number[] = [];
      let inSh = true;
      const mine = calls.flatMap(([n, a, r]): [string, string, string][] => {
        if (!inSh) return [];
        if (n === "exec") {
          inSh = a === "sh";
          return [[n, a, ""]];
        }
        if (n === "fork") {
          kids.push(Number(r));
          return [[n, "", "child"]];
        }
        return [[n === "_exit" ? "exit" : n, a, n === "wait" ? "child" : r]];
      });
      // The recording goes on to the end of the input.
      const theirs = main ? t.calls.slice(0, -2) : t.calls;
      assert.deepEqual(mine, theirs, `${s.version}: process ${pid}, ${p.name}`);
      assert.equal(kids.length, t.kids.length);
      t.kids.forEach((k, i) => same(k, kids[i], false));
    };
    same(s.trace, u.shell.pid, true);
  }
});

test("each version only adds lines, and sh.c is the last", () => {
  const n = (v: string, than: string) => added(VERSIONS[v], VERSIONS[than]).size;
  assert.deepEqual([VERSIONS.plain.split("\n").length, n("out", "plain"), n("both", "out"), n("amp", "both"), n("cd", "amp"), n("pipe", "cd")], [21, 5, 5, 2, 5, 13]);
  // The marks fall on whole blocks, closing brace included.
  assert.deepEqual([...added(VERSIONS.out)].sort((a, b) => a - b), [11, 12, 13, 14, 15]);
  assert.deepEqual([...added(VERSIONS.cd, VERSIONS.amp)].sort((a, b) => a - b), [7, 8, 9, 10, 11]);
  assert.deepEqual([...added(VERSIONS.cdchild, VERSIONS.amp)].sort((a, b) => a - b), [26, 27, 28, 29]);
  assert.equal(read("sh.c").replace(/^(#include.*\n)+\n/, ""), `${VERSIONS.pipe}\n`);
  assert.ok(Math.max(...Object.values(VERSIONS).flatMap((v) => v.split("\n")).map((l) => l.length)) <= 46);
});

const run = (source: string, ...lines: string[]) => {
  const u = new Unix(compile(source), FILES);
  const reports = lines.map((l) => u.type(l));
  return { u, last: reports.at(-1)! };
};

test("time, tape and trouble", () => {
  assert.equal(run(VERSIONS.pipe, "sleep 5").last.prompt, 5);
  assert.deepEqual(run(VERSIONS.pipe, "sleep 5 &").last, { prompt: 0, running: ["sleep"], stuck: "" });
  assert.equal(run(VERSIONS.pipe, "ls >/dev/ppt").u.tape, "cmds\nnames\nsrc\n");
  // A reader that keeps the pipe's write end open waits for itself.
  assert.equal(added(VERSIONS.pipe, VERSIONS.leaky).size, 1);
  assert.match(run(VERSIONS.leaky, "ls | wc -l").last.stuck, /sh in wait, wc in read/);
  assert.match(run("int main(void) { for (;;) ; }").u.halted, /400,000/);
  assert.match(run("int main(void) { for (;;) fork(); }").u.halted, /32 processes/);
  assert.match(run('int main(void) { for (;;) write(1, "aaaaaaaaaaaaaaaa", 16); }').u.halted, /output|steps/);
  assert.match(run("int main(void) { char *p; p = 0; *p = 1; }").u.screen, /Segmentation fault, line 1/);
  assert.match(run("int f(int n) { return f(n + 1); } int main(void) { f(0); }").u.screen + run("int f(int n) { return f(n + 1); } int main(void) { f(0); }").u.halted, /Segmentation|steps/);
});

test("each version does what the text says of it, and nothing before it", () => {
  const able = Object.fromEntries(Object.entries(VERSIONS).map(([v, s]) => [v, can(compile(s)).map(Number).join("")]));
  assert.deepEqual(FEATURES.map((f) => f.line), ["ls", "ls >there", "wc -l <names", "sleep 5 &", "sh <cmds", "cd src", "ls | sort -r"]);
  // Reading from a file is one change and two ticks.
  assert.deepEqual(able, { plain: "1000000", out: "1100000", both: "1110100", amp: "1111100", cdchild: "1111100", cd: "1111110", pipe: "1111111", leaky: "1111110" });
  const last = (v: string, ...l: string[]) => play(compile(VERSIONS[v]), l);
  // & takes away the shell's wait and nothing else.
  const names = (s: Session) => s.procs.map((p) => p.calls.map((c) => c.name).join(" "));
  const [on, off] = [names(last("amp", "sleep 5")), names(last("amp", "sleep 5 &"))];
  assert.deepEqual(on, ["read fork wait write", "exec sleep"]);
  assert.deepEqual(off, ["read fork write", "exec sleep"]);
  // One bar: ten calls, six of them closes.
  const bar = last("pipe", "ls | sort -r").procs.slice(1).flatMap((p) => p.calls.slice(0, p.calls.findIndex((c) => c.name === "exec")).map((c) => c.name));
  assert.equal(bar.length, 10);
  assert.equal(bar.filter((n) => n === "close").length, 6);
  assert.match(last("cdchild", "cd src", "pwd").screen, /\/usr\/ken\n/);
});

test("the markup is whole at build time and after odd input", () => {
  const html = render();
  assert.match(html, /% cat there\ncmds\nnames\nsrc\nthere\n/);
  assert.equal(html.match(/<em>/g)!.length, 26);
  assert.equal(html.match(/<mark>/g)!.length, 5);
  for (const l of ["", "<b>", "|", "| |", ">", "a".repeat(200), "ls ".repeat(66), "ls >there >too"]) {
    for (const v of ["plain", "pipe"]) {
      const s = play(compile(VERSIONS[v]), [l]);
      assert.equal(s.halted, "");
      assert.ok(!calls(s).includes("<b>"));
      note(s);
    }
  }
  assert.match(tape("a"), /<circle/);
});

test("mistakes are named at their line", () => {
  const error = (s: string): string => {
    try {
      compile(s);
    } catch (e) {
      if (e instanceof CError) return `${e.line}: ${e.message}`;
      throw e;
    }
    return "";
  };
  assert.equal(error(VERSIONS.plain.replace("arg[n] = 0;", "arg[n] = 0")), "14: ; expected before execvp");
  assert.equal(error(VERSIONS.plain.replace("arg[n] = 0;", "crate(w);")), "14: there is no function crate here");
  assert.equal(error(VERSIONS.plain.replace("pid == 0", "pdi == 0")), "8: pdi hasn’t been declared");
  assert.equal(error("int main(void) {"), "1: a } is missing for this {");
  assert.equal(error(""), "1: there is no main");
  assert.equal(error("int main(void) { close(); }"), "1: close takes 1 argument, not 0");
  // Nothing cut off in the middle throws anything but a named mistake.
  for (let i = 0; i < VERSIONS.pipe.length; i += 7) error(VERSIONS.pipe.slice(0, i));
});

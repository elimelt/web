// The shell descriptor tables against system calls recorded from dash 0.5.12
// with strace -f (record.py beside the Unix note writes recorded.json): the
// "dash" planner must produce the recorded calls one for one, after the
// normalization record.py documents. The "paper" planner is checked by
// properties: every program starts with the same descriptors as under dash
// (except a background job's /dev/null), no child holds a pipe end it does
// not use, and the shell ends with the table it started with.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { load } from "./load.mjs";

const m = await load("components/shell-fd-tables/model.ts");
const r = await load("components/shell-fd-tables/render.ts");
const here = path.dirname(fileURLToPath(import.meta.url));
const recorded = JSON.parse(
  readFileSync(path.join(here, "../../../../content/systems/research/os-and-virtualization/unix-timesharing-system-shell-fd-tables/recorded.json"), "utf8"),
);

const planFor = (line, mode) => {
  const p = m.parse(line);
  assert.ok(p.ok, line);
  return m.plan(p.line, mode);
};

test("the fixture covers pipelines, redirections, 2>&1 in both orders and background jobs", () => {
  assert.ok(recorded.lines.length >= 20);
  const lines = recorded.lines.map((l) => l.line);
  for (const s of ["2>&1 >", "> all.txt 2>&1", "&", "| sort -r |", ">>", "<"]) assert.ok(lines.some((l) => l.includes(s)), s);
});

// wait() returns children in the order they exit, which the shell does not
// choose, so a run of waits is compared as a set.
const sortWaits = (procs) =>
  procs.map((p) => {
    const calls = [...p.calls];
    for (let i = 0; i < calls.length; ) {
      let j = i;
      while (j < calls.length && calls[j].call === "wait") j++;
      if (j > i) calls.splice(i, j - i, ...calls.slice(i, j).sort((a, b) => a.ret.localeCompare(b.ret)));
      i = j + 1;
    }
    return { ...p, calls };
  });

for (const rec of recorded.lines) {
  test(`dash plan matches strace call by call: ${rec.line}`, () => {
    const p = planFor(rec.line, "dash");
    const got = p.procs.map((proc) => ({ name: proc.name, calls: proc.calls }));
    assert.deepEqual(sortWaits(got), sortWaits(rec.procs));
  });
}

const view = (p, proc) => {
  const t = p.tables[proc][p.tables[proc].length - 1];
  return Object.fromEntries(m.visible(t).map((fd) => [fd, m.describeObj(t.get(fd))]));
};

test("the paper's plan starts every program with the descriptors dash gives it", () => {
  for (const rec of recorded.lines) {
    const dash = planFor(rec.line, "dash");
    const paper = planFor(rec.line, "paper");
    const bg = m.parse(rec.line).line.background;
    assert.equal(paper.procs.length, dash.procs.length);
    for (let i = 1; i < paper.procs.length; i++) {
      const a = view(paper, i);
      const b = view(dash, i);
      if (bg && i === 1 && b[0] === "/dev/null") {
        assert.equal(a[0], "terminal");
        delete a[0];
        delete b[0];
      }
      assert.deepEqual(a, b, `${rec.line}, ${paper.procs[i].name}`);
    }
  }
});

test("children hold only the pipe ends they use, and the shell ends where it started", () => {
  for (const rec of recorded.lines) {
    for (const mode of ["paper", "dash"]) {
      const p = planFor(rec.line, mode);
      for (let i = 1; i < p.procs.length; i++) {
        const t = p.tables[i][p.tables[i].length - 1];
        for (const fd of m.visible(t))
          if (t.get(fd).kind === "pipe") assert.ok(t.get(fd) === t.get(0) || t.get(fd) === t.get(1), `${rec.line} ${mode}: ${p.procs[i].name} holds an unused pipe end at ${fd}`);
        assert.equal(p.procs[i].calls.at(-1).call, "exec");
      }
      const sh = p.tables[0];
      assert.deepEqual(view({ tables: [[sh.at(-1)]] }, 0), view({ tables: [[sh[0]]] }, 0), `${rec.line} ${mode}: shell table restored`);
      // every pipe's write end is closed in the shell, so readers see end of file
      assert.ok(![...sh.at(-1).values()].some((o) => o.kind === "pipe"));
    }
  }
});

test("parse accepts the operators and rejects what it does not model", () => {
  const p = m.parse("cat<in.txt|wc -l>>n 2>&1 &");
  assert.ok(p.ok);
  assert.equal(p.line.background, true);
  assert.deepEqual(p.line.cmds[0], { argv: ["cat"], redirs: [{ fd: 0, op: "<", target: "in.txt" }] });
  assert.deepEqual(p.line.cmds[1].redirs, [
    { fd: 1, op: ">>", target: "n" },
    { fd: 2, op: ">&", target: "1" },
  ]);
  for (const bad of ["", "ls |", "| wc", "ls & wc", "echo $HOME", "ls >", "ls 2>&x", "a | b | c | d | e"]) assert.equal(m.parse(bad).ok, false, bad);
});

test("render returns the finished figure with every control disabled", () => {
  const html = r.render({});
  assert.match(html, /<figure class="sft" data-mode="paper">/);
  assert.match(html, /exec\(&quot;wc&quot;, &quot;-l&quot;\)/);
  assert.equal((html.match(/<svg/g) || []).length, 2, "wide and narrow layouts");
  assert.ok(!/<(input|button|select)(?![^>]*disabled)[^>]*>/.test(html), "every control starts disabled");
  assert.match(r.render({ mode: "dash", line: "ls > there" }), /fcntl\(1, F_DUPFD, 10\) = 11/);
  assert.match(r.render({ line: "ls $X" }), /value="cat &lt; in.txt/);
});

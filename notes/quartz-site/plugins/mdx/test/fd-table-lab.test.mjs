// Checks the descriptor-table model against real processes: 150 random
// sequences of open, dup, close, write, lseek, fork and exit recorded on
// Linux (handle-tables-fd-table-lab/record.py beside the note), with every
// process's descriptors read from /proc/<pid>/fd and every offset from
// /proc/<pid>/fdinfo after each call. Each returned descriptor number, each
// table and offset, and each file size must match.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { load } from "./load.mjs";

const m = await load("components/fd-table-lab/model.ts");
const r = await load("components/fd-table-lab/render.ts");
const here = path.dirname(fileURLToPath(import.meta.url));
const rec = JSON.parse(
  readFileSync(
    path.join(here, "../../../../content/systems/operating-systems/kernels-and-processes/handle-tables-fd-table-lab/fixtures.json"),
    "utf8",
  ),
);

const toCall = (op) => {
  switch (op[0]) {
    case "open": return { op: "open", path: op[1] };
    case "dup": return { op: "dup", fd: op[1] };
    case "close": return { op: "close", fd: op[1] };
    case "write": return { op: "write", fd: op[1], n: op[2] };
    case "lseek": return { op: "lseek", fd: op[1], off: op[2] };
    case "fork": return { op: "fork" };
    case "exit": return { op: "exit" };
  }
};

function view(s, pid) {
  const p = s.procs.find((x) => x.id === pid);
  const rows = [];
  p.fds.forEach((id, fd) => {
    if (id == null) return;
    const d = m.descOf(s, id);
    rows.push([fd, d.path === m.TERMINAL ? "null" : d.path, d.off]);
  });
  return rows;
}

test("every call matches the recorded processes", () => {
  let calls = 0;
  const seen = new Set();
  for (const steps of rec.trials) {
    let s = m.initial(rec.files, 100);
    for (const step of steps) {
      const pid = step.proc + 1; // the recorder numbers processes from 0
      const res = m.apply(s, pid, toCall(step.op));
      s = res.state;
      const what = JSON.stringify(step.op);
      assert.equal(res.out, step.out === 0 && step.op[0] === "exit" ? 0 : step.out, what);
      assert.deepEqual(s.procs.map((p) => String(p.id - 1)).sort(), Object.keys(step.state).sort(), what);
      for (const [k, rows] of Object.entries(step.state)) assert.deepEqual(view(s, Number(k) + 1), rows, what);
      assert.deepEqual(s.sizes, step.sizes, what);
      seen.add(`${step.op[0]}:${typeof step.out === "string" ? step.out : "ok"}`);
      calls++;
    }
  }
  assert.ok(calls > 1500, `${calls} calls`);
  for (const k of ["open:ok", "dup:ok", "dup:EBADF", "close:ok", "close:EBADF", "write:ok", "lseek:ok", "fork:child", "exit:ok"]) assert.ok(seen.has(k), k);
});

test("reference counts equal the number of slots that point at each description", () => {
  for (const steps of rec.trials.slice(0, 60)) {
    let s = m.initial(rec.files, 100);
    for (const step of steps) {
      s = m.apply(s, step.proc + 1, toCall(step.op)).state;
      for (const d of s.descs) assert.equal(d.ref, m.holders(s, d.id).length);
      for (const p of s.procs) for (const id of p.fds) if (id != null) assert.ok(s.descs.some((d) => d.id === id));
    }
  }
});

test("the table refuses a ninth descriptor", () => {
  let s = m.initial(m.FILES);
  for (let i = 3; i < 8; i++) s = m.apply(s, 1, { op: "open", path: "a.txt" }).state;
  assert.equal(m.apply(s, 1, { op: "open", path: "a.txt" }).out, "EMFILE");
  assert.equal(m.apply(s, 1, { op: "dup", fd: 3 }).out, "EMFILE");
});

test("render draws the finished figure with every control disabled", () => {
  const html = r.render({});
  assert.match(html, /<figure class="fd-table-lab"/);
  assert.ok(!/<(select|button|input)(?![^>]*disabled)[^>]*>/.test(html), "every control starts disabled");
  assert.ok(!/tabindex="0"/.test(html), "no SVG control is focusable before the script runs");
  assert.equal((html.match(/<svg /g) || []).length, 2, "wide and narrow layouts");
  assert.match(html, /a\.txt/);
});

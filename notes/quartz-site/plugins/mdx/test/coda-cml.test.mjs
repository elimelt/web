// Checks the Coda CML stepper's log against an independent reference: a
// separate Python port of Venus's vol_cml.cc (cml.py in the note's
// experiments). The Python results come from 150 random sessions and from
// four recorded strace workloads; the figure's vim preset must be an exact
// excerpt of the recorded edit trace.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { gunzipSync } from "node:zlib";
import { load } from "./load.mjs";

const m = await load("components/coda-cml/model.ts");
const r = await load("components/coda-cml/render.ts");
const here = path.dirname(fileURLToPath(import.meta.url));
const exp = path.join(here, "../../../../content/systems/distributed-systems/replication-and-consistency/disconnected-operation-experiments");
const gz = (p) => gunzipSync(readFileSync(path.join(exp, p))).toString("utf8");
const sessions = JSON.parse(gz("reference-sessions.json.gz"));
const results = JSON.parse(readFileSync(path.join(exp, "results.json"), "utf8"));
const trace = (w) => gz(`ops/${w}-1.ops.jsonl.gz`).trim().split("\n").map((l) => JSON.parse(l));

const summary = (ops, opts) => {
  const { cml, appended } = m.replay(ops, opts);
  // cml.py counts self-cancelling removes and rmdirs, which are never appended,
  // among its cancellations; the model keeps them apart.
  return { surviving: cml.recs.map((x) => [x.seq, x.op, x.fid]), appended, cancelled: cml.cancelled + cml.unlogged };
};

test("150 random sessions match the Python port, with and without optimizations", () => {
  assert.equal(sessions.length, 150);
  let cancelled = 0;
  sessions.forEach((s, i) => {
    assert.deepEqual(summary(s.ops, true), s.opt, `session ${i} optimized`);
    assert.deepEqual(summary(s.ops, false), s.plain, `session ${i} plain`);
    cancelled += s.opt.cancelled;
  });
  assert.ok(cancelled > 1000, "the sessions exercise cancellation");
});

test("recorded workloads shrink exactly as results.json reports", () => {
  for (const w of ["build", "edit", "git", "pip"]) {
    const ops = trace(w);
    const want = results.find((x) => x.workload === w && x.run === 1);
    assert.equal(ops.length, want.operations, w);
    assert.equal(m.replay(ops, false).cml.recs.length, want.unoptimized_records, w);
    const opt = m.replay(ops, true).cml.recs;
    assert.equal(opt.length, want.optimized_records, w);
    const by = {};
    for (const x of opt) by[x.op] = (by[x.op] ?? 0) + 1;
    assert.deepEqual(by, want.surviving_by_op, w);
  }
});

test("the vim preset is operations 15-17 and 19-29 of trace edit-1", () => {
  const ops = trace("edit");
  assert.deepEqual(m.VIM_FIRST, ops.slice(15, 18));
  assert.deepEqual(m.VIM_SAVE, ops.slice(19, 30));
  const steps = m.presets.vim.steps.map((s) => s.op);
  assert.deepEqual(steps, [...ops.slice(15, 18), ...ops.slice(19, 30)]);
});

test("closed-form cases: repeated stores, scratch files, chown fences, links", () => {
  const stores = Array.from({ length: 50 }, () => ({ op: "store", fid: 7 }));
  assert.equal(m.replay(stores).cml.recs.length, 1);
  const scratch = [
    { op: "create", pfid: 0, name: "t", fid: 9 },
    { op: "store", fid: 9 },
    { op: "chmod", fid: 9 },
    { op: "remove", pfid: 0, name: "t", fid: 9, nlink: 1 },
  ];
  assert.equal(m.replay(scratch).cml.recs.length, 0);
  // A chown between two stores keeps the earlier store.
  const fenced = [{ op: "store", fid: 3 }, { op: "chown", fid: 3 }, { op: "store", fid: 3 }];
  assert.deepEqual(m.replay(fenced).cml.recs.map((x) => x.op), ["store", "chown", "store"]);
  // Removing one of two links cancels nothing (Venus requires a link count of 1).
  const linked = [...scratch.slice(0, 2), { op: "link", pfid: 0, name: "u", fid: 9 }, { op: "remove", pfid: 0, name: "t", fid: 9, nlink: 2 }];
  assert.deepEqual(m.replay(linked).cml.recs.map((x) => x.op), ["create", "store", "link", "remove"]);
});

test("cancelled counts only logged records: appended - in log = cancelled", () => {
  for (const s of sessions)
    for (const opts of [true, false]) {
      const { cml, appended } = m.replay(s.ops, opts);
      assert.equal(appended - cml.recs.length, cml.cancelled);
    }
  const vim = m.presets.vim;
  for (let k = 0; k <= vim.steps.length + 3; k++) {
    const v = m.viewAt(vim, k, true);
    assert.equal(v.appended - v.inLog, v.cancelled, `vim step ${k}`);
  }
  // After vim deletes 4913: 6 appended, 2 in the log, 4 cancelled (1 + 3).
  const at8 = m.viewAt(vim, 8, true);
  assert.deepEqual([at8.appended, at8.inLog, at8.cancelled], [6, 2, 4]);
  const end = m.viewAt(vim, vim.steps.length + 3, true);
  assert.deepEqual([end.ops, end.appended, end.inLog, end.cancelled], [14, 12, 2, 10]);
  // The store that cancels store 10 also takes chmod 2, which chmod 11 now overrides.
  assert.match(m.viewAt(vim, 14, true).text, /with store 10 gone, chmod 11 now overrides chmod 2/);
});

test("reintegration: vim commits, the conflict preset aborts on notes.txt only", () => {
  const vim = m.presets.vim;
  const end = m.viewAt(vim, vim.steps.length + 3, true);
  assert.equal(end.outcome, "committed");
  assert.deepEqual(end.rows.map((x) => x.op), ["chmod", "store"]);
  const c = m.presets.conflict;
  for (const opts of [true, false]) {
    const v = m.viewAt(c, c.steps.length + 3, opts);
    assert.equal(v.outcome, "aborted");
    const bad = v.rows.filter((x) => x.state === "conflict");
    assert.deepEqual(bad.map((x) => x.label), ["notes.txt"]);
    // the new name in doc/ validates although B changed doc/
    assert.equal(v.rows.find((x) => x.op === "create").state, "ok");
  }
});

test("views stay within the reserved space at every step", () => {
  for (const key of Object.keys(m.presets)) {
    const sc = m.presets[key];
    const ext = m.extent(sc);
    for (const opts of [true, false])
      for (let k = 0; k <= sc.steps.length + 3; k++) {
        const v = m.viewAt(sc, k, opts);
        assert.ok(v.rows.length <= ext.rows && v.server.length <= ext.server);
        // six lines of about 44 characters at phone width
        assert.ok(v.text.length <= 250, `${key} step ${k}: ${v.text.length} characters`);
      }
  }
});

test("render: two presets, disabled controls, the figure's root class", () => {
  for (const preset of ["vim", "conflict"]) {
    const html = r.render({ preset });
    assert.match(html, /^<figure class="codcm" data-preset="/);
    assert.match(html, /name="next" class="codcm-primary" disabled/);
    assert.match(html, /name="opts" checked disabled/);
    assert.ok(!/undefined|NaN/.test(html));
  }
  assert.match(r.render({ preset: "nope" }), /data-preset="vim"/);
});

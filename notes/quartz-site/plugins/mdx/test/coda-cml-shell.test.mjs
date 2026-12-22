// Checks the Coda modify-log shell against independent references in the
// note's experiments: cml.py, a separate Python port of Venus's vol_cml.cc
// (150 random operation sessions and four recorded strace workloads), and
// shell_ref.py, a separate Python implementation of the figure's shell and
// reintegration check, run on 400 random command sessions with random server
// changes.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { gunzipSync } from "node:zlib";
import { load } from "./load.mjs";

const m = await load("components/coda-cml-shell/model.ts");
const r = await load("components/coda-cml-shell/render.ts");
const here = path.dirname(fileURLToPath(import.meta.url));
const exp = path.join(here, "../../../../content/systems/distributed-systems/replication-and-consistency/disconnected-operation-experiments");
const gz = (p) => gunzipSync(readFileSync(path.join(exp, p))).toString("utf8");

test("400 random shell sessions match shell_ref.py: rejections, surviving log, conflicts", () => {
  const sessions = JSON.parse(gz("shell-sessions.json.gz"));
  assert.equal(sessions.length, 400);
  let conflicts = 0;
  let rejected = 0;
  const kinds = new Set();
  sessions.forEach((s, i) => {
    const got = m.runSession(s.cmds);
    assert.equal(got.error?.at ?? null, s.rejected, `session ${i} rejection`);
    assert.deepEqual(got.cml.recs.map((x) => [x.seq, x.op, x.fid]), s.surviving, `session ${i} log`);
    assert.equal(got.unoptimized, s.plain, `session ${i} unoptimized`);
    const v = m.reintegrate(got.cml.recs, s.events);
    assert.deepEqual(v.map((x) => [x.seq, x.kind]), s.conflicts, `session ${i} conflicts`);
    conflicts += v.length;
    rejected += s.rejected === null ? 0 : 1;
    for (const x of v) kinds.add(x.kind);
  });
  assert.ok(conflicts > 500 && rejected > 50, "the sessions exercise conflicts and rejections");
  assert.equal(kinds.size, 6, "every kind of conflict occurs");
});

test("150 random operation sessions and the recorded workloads match cml.py", () => {
  const sessions = JSON.parse(gz("reference-sessions.json.gz"));
  const summary = (ops, opts) => {
    const { cml, appended } = m.replay(ops, opts);
    return { surviving: cml.recs.map((x) => [x.seq, x.op, x.fid]), appended, cancelled: cml.cancelled + cml.unlogged };
  };
  for (const s of sessions) {
    assert.deepEqual(summary(s.ops, true), s.opt);
    assert.deepEqual(summary(s.ops, false), s.plain);
  }
  const results = JSON.parse(readFileSync(path.join(exp, "results.json"), "utf8"));
  for (const w of ["build", "edit", "git", "pip"]) {
    const ops = gz(`ops/${w}-1.ops.jsonl.gz`).trim().split("\n").map((l) => JSON.parse(l));
    const want = results.find((x) => x.workload === w && x.run === 1);
    assert.equal(m.replay(ops, false).cml.recs.length, want.unoptimized_records, w);
    assert.equal(m.replay(ops, true).cml.recs.length, want.optimized_records, w);
  }
});

test("closed-form sessions", () => {
  const ship = (cmds) => m.runSession(cmds).cml.recs.map((x) => `${x.op} ${x.fid}`);
  // n saves of one file leave one store.
  assert.deepEqual(ship(Array(25).fill("write doc/notes.txt")), ["store 2"]);
  // A scratch file created and removed while disconnected leaves nothing.
  assert.deepEqual(ship(["write a", "chmod a", "rm a"]), []);
  // A chown between two stores fences the earlier store.
  assert.deepEqual(ship(["write doc/todo.txt", "chown eli doc/todo.txt", "write doc/todo.txt"]), ["store 3", "chown 3", "store 3"]);
  // Removing one of two links cancels nothing.
  assert.deepEqual(ship(["write a", "ln a b", "rm a"]), ["create 10", "store 10", "link 10", "remove 10"]);
  // mkdir, a file inside, its removal, rmdir: nothing reaches the server.
  assert.deepEqual(ship(["mkdir t", "write t/x", "rm t/x", "rmdir t"]), []);
  // Moving onto a directory moves into it; replacing a file logs its remove.
  const s = m.runSession(["mv doc/todo.txt src", "mv src/todo.txt src/main.c"]);
  assert.deepEqual(s.cml.recs.map((x) => [x.op, x.fid]), [["rename", 3], ["remove", 5], ["rename", 3]]);
  assert.deepEqual(s.recs.map((x) => x.label), ["doc/todo.txt → src/todo.txt", "src/main.c", "src/todo.txt → src/main.c"]);
  for (const bad of ["rm doc", "rmdir doc", "mkdir doc", "mv doc doc/x", "ln doc x", "write nope/a", "cat a", ""]) {
    assert.ok(m.runSession([bad]).error, bad);
  }
});

test("each record's cancelledBy agrees with replaying the commands up to each point", () => {
  const sessions = JSON.parse(gz("shell-sessions.json.gz")).slice(0, 80);
  for (const s of [...sessions.map((x) => x.cmds), m.START]) {
    const full = m.runSession(s);
    for (let k = 1; k <= full.cmds.length; k++) {
      const alive = new Set(m.runSession(s.slice(0, k)).cml.recs.map((x) => x.seq));
      for (const rec of full.recs.filter((x) => x.cmd < k)) {
        assert.equal(alive.has(rec.seq), !(rec.cancelledBy < k), `record ${rec.seq} after ${k} commands`);
      }
    }
    for (const [i, c] of full.cmds.entries()) {
      const want = full.recs.filter((x) => x.cancelledBy === i && x.cmd !== i).map((x) => x.seq);
      assert.deepEqual([...c.cancels].sort((a, b) => a - b), want.sort((a, b) => a - b));
    }
  }
});

test("the opening session: 11 commands, 6 of 11 records ship, notes.txt conflicts", () => {
  const d = r.derive(r.initialState());
  assert.equal(d.session.cmds.length, 11);
  assert.equal(d.session.recs.length, 11);
  assert.equal(d.session.cml.recs.length, 6);
  assert.equal(d.session.unoptimized, 13);
  assert.deepEqual(d.verdicts.map((v) => [v.seq, v.kind]), [[1, "update/update"], [2, "update/update"]]);
});

test("render: the finished figure with every control disabled, and no ids", () => {
  const html = r.render();
  assert.match(html, /^<figure class="coda-cml-shell">/);
  const d = r.derive(r.initialState());
  assert.equal((html.match(/class="coda-cml-shell-rec /g) ?? []).length, d.session.recs.length);
  assert.equal((html.match(/coda-cml-shell-gone/g) ?? []).length, 5);
  assert.equal((html.match(/<li class="coda-cml-shell-cmd/g) ?? []).length, 11);
  for (const tagm of html.matchAll(/<(input|button|select)\b[^>]*>/g)) {
    assert.match(tagm[0], /\sdisabled/, tagm[0]);
  }
  assert.ok(!/\sid=/.test(html));
  assert.ok(!/undefined|NaN/.test(html));
  assert.match(html, /Reintegration aborts/);
});

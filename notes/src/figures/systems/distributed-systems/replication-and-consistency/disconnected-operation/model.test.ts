import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { gunzipSync } from "node:zlib";
import { appendOp, emptyCml, type Op } from "./log/cml.ts";
import { linesHtml } from "./log/render.ts";
import { left, play, TRIP } from "./log/shell.ts";
import { CHANGES, coda, git } from "./other/model.ts";
import { rows, WAITS } from "./wait/model.ts";

const dir = path.join(path.dirname(fileURLToPath(import.meta.url)), "../../../../../../content/systems/distributed-systems/replication-and-consistency/disconnected-operation-experiments");
const recorded = JSON.parse(readFileSync(path.join(dir, "git-session.json"), "utf8")) as typeof import("../../../../../../content/systems/distributed-systems/replication-and-consistency/disconnected-operation-experiments/git-session.json");
const lines = (f: string) => gunzipSync(readFileSync(path.join(dir, f))).toString().split("\n").filter(Boolean).map((l) => JSON.parse(l));

test("the log agrees with cml.py on 150 random sessions", () => {
  const sessions = JSON.parse(gunzipSync(readFileSync(path.join(dir, "reference-sessions.json.gz"))).toString());
  assert.equal(sessions.length, 150);
  for (const s of sessions) {
    for (const [opts, want] of [[true, s.opt], [false, s.plain]]) {
      let c = emptyCml();
      for (const op of s.ops) c = appendOp(c, op as Op, opts).cml;
      assert.deepEqual(c.recs.map((r) => [r.seq, r.op, r.fid]), want.surviving);
    }
  }
});

test("records sent after a wait, recomputed here, are those of waiting.py", () => {
  const logs = rows(0).map((r) => r.key);
  for (const [li, key] of logs.entries()) {
    const ops: Op[] = lines(`ops/${key}-1.ops.jsonl.gz`);
    WAITS.forEach((w, step) => {
      let c = emptyCml();
      const place = new Map<number, [number, number]>();
      const sent = new Set<number>();
      let slot = 0;
      ops.forEach((op, i) => {
        const due = c.recs.filter((r) => i - place.get(r.seq)![0] >= w);
        for (const r of due) sent.add(place.get(r.seq)![1]);
        c = { ...c, recs: c.recs.slice(due.length) };
        const res = appendOp(c, op);
        c = res.cml;
        const two = op.op === "rename" && op.tfid !== undefined;
        for (const r of res.appended) place.set(r.seq, [i, slot + (two && r.op === "rename" ? 1 : 0)]);
        slot += two ? 2 : 1;
      });
      for (const r of c.recs) sent.add(place.get(r.seq)![1]);
      const row = rows(step)[li];
      assert.equal(row.records, slot);
      assert.equal(row.sent, sent.size, `${key} ${w}`);
      const drawn = row.bars.flatMap(([a, n]) => Array.from({ length: n }, (_, k) => a + k));
      assert.deepEqual(drawn, [...sent].sort((a, b) => a - b));
    });
  }
});

const kept = (cmds: string[]) => left(play(cmds)).map((r) => `${r.op} ${r.what}`);

test("the trip, and what the text says about it", () => {
  const s = play(TRIP);
  assert.equal(s.full, 11);
  assert.deepEqual(kept(TRIP), ["create draft.txt", "store draft.txt", "rename draft.txt → plan.txt", "store notes.txt", "remove old.txt"]);
  assert.deepEqual(kept([...TRIP, "rm plan.txt"]), ["store notes.txt", "remove old.txt"]);
  assert.deepEqual(kept(["mkdir tmp", "write tmp/scratch", "mv tmp/scratch keep.txt", "rmdir tmp"]).length, 5);
  assert.match(play(["cat budget.txt"]).lines[0].error!, /not cached/);
  assert.deepEqual(kept(["write a", "ln a b", "rm a"]), ["create a", "store a", "link b", "remove a"]);
  assert.deepEqual(kept(["write a", "ln a b", "rm a", "rm b"]), []);
});

test("the figure shows every record it counts", () => {
  const shown = (s: ReturnType<typeof play>) => (linesHtml(s).match(/class="dl-rec[ "]/g) ?? []).length;
  const more = [["write a", "write b", "mv a b"], ["write a", "mv a notes.txt"], ["mkdir d", "write d/a", "mv d/a k", "rmdir d"], ["write a", "ln a b", "rm a", "rm b"]];
  for (const cmds of [TRIP, [...TRIP, "rm plan.txt"], ...more]) assert.equal(shown(play(cmds)), play(cmds).full, cmds.join("; "));
});

test("what a plain push checks, as recorded", () => {
  const pushes = Object.entries(recorded.pushes);
  assert.equal(pushes.length, 3);
  for (const [name, p] of pushes) assert.equal(p.accepted, name.endsWith("lease") ? p.server_where_last_seen : p.server_tip_is_ancestor, name);
  for (const c of Object.values(recorded.cases)) {
    assert.match(c.push, /\[rejected\]/);
    for (const how of [c.merge, c.rebase, c.squashed]) assert.equal("second_push" in how, how.clean);
  }
});

test("a merge of two sales keeps one of them, as recorded", () => {
  assert.deepEqual(recorded.count, { clean: true, left: "9" });
});

test("odd input is refused, never thrown", () => {
  for (const t of ["", "rm", "rm /", "rm ..", "mv a", "fly", "mkdir tmp/tmp", "mv notes.txt notes.txt", "rmdir notes.txt", "write x/y/z", "cat \u0000", "write <b>"]) assert.ok(play([t]).lines[0].error, t);
  assert.ok(play(["mkdir a", "mkdir a/b", "mv a a/b"]).lines[2].error);
});

test("verdicts on the other laptop's nine changes", () => {
  const table = Object.fromEntries(CHANGES.map((c) => [c.key, [coda(c.key).ok, git(c.key).merge, git(c.key).rebase].map((x) => (x ? "+" : "-")).join("")]));
  assert.deepEqual(table, { todo: "+++", ideas: "+++", scratch: "++-", draft: "-+-", same: "-+-", far: "-++", near: "---", plan: "---", old: "---" });
  assert.equal(coda("draft").steps[0].ok, false);
  assert.equal(coda("old").steps.at(-1)!.ok, false);
});

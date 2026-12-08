// Checks the pipeline trace against an independent Python replay
// (content/systems/operating-systems/kernels-and-processes/3-the-programming-
// interface-experiments/figure_reference.py, which writes figure_fixtures.json
// from the same figure.json), against strace's own -y annotations, and the
// markup.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { load } from "./load.mjs";

const m = await load("components/pipeline-trace/model.ts");
const r = await load("components/pipeline-trace/render.ts");
const dir = new URL("../../../../content/systems/operating-systems/kernels-and-processes/3-the-programming-interface-experiments/", import.meta.url);
const fixtures = JSON.parse(readFileSync(new URL("figure_fixtures.json", dir), "utf8"));
const data = JSON.parse(readFileSync(new URL("figure.json", dir), "utf8"));

const label = (o) => (o.kind === "file" ? o.name : `${o.pipe}:${o.kind}`);

test("every step's state matches the Python replay", () => {
  for (const key of m.RUNS) {
    const snaps = m.replay(data.runs[key]);
    const want = fixtures[key];
    assert.equal(snaps.length, want.length, key);
    snaps.forEach((s, i) => {
      const got = {
        procs: s.procs.map((p) => ({ pid: p.pid, prog: p.prog, state: p.state, fds: Object.fromEntries(Object.entries(p.fds).map(([fd, o]) => [fd, label(o)])) })),
        pipes: s.pipes.map((q) => ({ id: q.id, bytes: q.bytes, readers: q.readers.length, writers: q.writers.length })),
        files: s.files,
      };
      assert.deepEqual(got, want[i], `${key} step ${i}: ${data.runs[key].steps[i].text}`);
    });
  }
});

test("the replayed tables agree with every descriptor strace annotated", () => {
  for (const key of m.RUNS) {
    const run = data.runs[key];
    let s = m.initial(run);
    let checked = 0;
    for (const step of run.steps) {
      assert.deepEqual(m.mismatches(s, step), [], step.text);
      checked += (step.text.match(/\d<[^>]*>/g) ?? []).length;
      s = m.apply(s, step);
    }
    assert.ok(checked > 20, `${key}: ${checked} annotations`);
  }
});

test("a replay that drifts from the trace is rejected", () => {
  const run = structuredClone(data.runs["reader-first"]);
  // drop the shell's close of the write end: wc's EOF read must then fail
  const i = run.steps.findIndex((s) => s.pid === run.shell_pid && s.text.startsWith("close(4<"));
  run.steps.splice(i, 1);
  assert.throws(() => m.replay(run));
});

test("the parser splits strace lines", () => {
  assert.deepEqual(m.parseCall('dup2(4<pipe:[21353]>, 1<out.txt>) = 1<pipe:[21353]>'), { name: "dup2", args: ["4<pipe:[21353]>", "1<out.txt>"], ret: "1<pipe:[21353]>" });
  assert.deepEqual(m.parseCall('write(1<pipe:[1]>, "a, b)\\n"..., 1403) = 1403'), { name: "write", args: ["1<pipe:[1]>", '"a, b)\\n"...', "1403"], ret: "1403" });
  assert.equal(m.parseCall("close(-1) = -1 EBADF (Bad file descriptor)").ret, "-1 EBADF (Bad file descriptor)");
  assert.equal(m.display('execve("/usr/bin/ls", ["ls", "/etc"], 0x5594bd795998 /* 197 vars */) = 0'), 'execve("/usr/bin/ls", ["ls", "/etc"], envp) = 0');
  assert.equal(m.display("dup2(4<pipe:[21353]>, 1<out.txt>) = 1<pipe:[21353]>"), "dup2(4, 1) = 1");
});

test("the recordings show what the note says", () => {
  const rf = m.replay(data.runs["reader-first"]);
  const wf = m.replay(data.runs["writer-first"]);
  // reader-first: wc blocks on the empty pipe while ls still holds the write end
  const ri = data.runs["reader-first"].steps.findIndex((s) => s.phase === "begin" && s.text.startsWith("read("));
  const wcPid = m.pidsOf(data.runs["reader-first"])[2];
  assert.equal(rf[ri].procs.find((p) => p.pid === wcPid).state, "blocked:read");
  assert.equal(rf[ri].pipes[0].writers.length, 1);
  // writer-first: ls is reaped while its 1,403 bytes are still in the pipe
  const lsPid = m.pidsOf(data.runs["writer-first"])[1];
  const k = wf.findIndex((s) => s.procs.find((p) => p.pid === lsPid)?.state === "reaped");
  assert.equal(wf[k].pipes[0].bytes, 1403);
  assert.equal(wf[k].pipes[0].writers.length, 0);
  // both: wc's output is 4 bytes, the pipe ends with no references
  for (const s of [rf, wf]) {
    const last = s[s.length - 1];
    assert.equal(last.files["out.txt"], 4);
    assert.equal(last.pipes[0].readers.length + last.pipes[0].writers.length, 0);
  }
  assert.equal(data.summary["reader-first"] + data.summary["writer-first"], data.summary.runs);
});

test("narration exists for every step and reads cleanly", () => {
  for (const key of m.RUNS) {
    const run = data.runs[key];
    const snaps = m.replay(run);
    run.steps.forEach((_, i) => {
      const t = m.narrate(run, snaps, i);
      assert.ok(t.length > 20, `${key} ${i}`);
      assert.ok(!/undefined|NaN|\[object/.test(t), t);
      assert.ok(!/ 1 (read|write) ends/.test(t), t);
    });
  }
});

test("the markup renders both runs with disabled controls", () => {
  for (const run of ["reader-first", "writer-first"]) {
    const html = r.render({ run });
    assert.match(html, new RegExp(`data-run="${run}"`));
    assert.match(html, /<button type="button" name="next" aria-label="Next call" disabled>/);
    assert.match(html, /call 1 \/ 31/);
    assert.match(html, /not forked yet/);
    assert.ok(!/undefined|NaN/.test(html));
  }
  assert.match(r.render({}), /data-run="reader-first"/);
  // every step of both runs draws
  for (const key of m.RUNS) {
    const s = r.load(key, 0);
    for (s.step = 0; s.step < s.run.steps.length; s.step++) {
      for (const html of [r.procs(s), r.pipePanel(s), r.callLine(s), r.lanes(s)]) assert.ok(!/undefined|NaN/.test(html), `${key} ${s.step}`);
    }
  }
});

test("the timeline draws one dot per call, the current one last, and a legend for each mark", () => {
  for (const key of m.RUNS) {
    const s = r.load(key, 0);
    for (s.step = 0; s.step < s.run.steps.length; s.step++) {
      const svg = r.lanes(s);
      const dots = [...svg.matchAll(/<circle class="([^"]+)"/g)].map((x) => x[1]);
      assert.equal(dots.length, s.run.steps.length);
      assert.equal(dots.filter((c) => c.includes("plt-cur")).length, 1);
      assert.match(dots[dots.length - 1], /plt-cur/);
      assert.equal(dots.filter((c) => c.includes("plt-past")).length, s.step);
      assert.equal((svg.match(/class="plt-cursor"/g) || []).length, 1);
    }
  }
  const html = r.render({});
  for (const cls of ["plt-dot plt-cur", "plt-dot plt-past", "plt-dot\"", "plt-blk"]) assert.ok(html.includes(`<ul class="plt-legend">`) && html.split(`<ul class="plt-legend">`)[1].includes(cls), cls);
});

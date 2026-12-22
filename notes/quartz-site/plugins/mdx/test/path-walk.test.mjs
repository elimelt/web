// Checks the pathname-resolution model against the Linux kernel itself:
// path-walk.fixture.json holds what open(path, O_PATH) returned inside a
// chroot of the recorded tree for 1,405 paths (10 presets and 1,395 random
// ones), as root and as uid 65534, written by build_tree.py beside the note.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { load } from "./load.mjs";

const m = await load("components/path-walk/model.ts");
const r = await load("components/path-walk/render.ts");
const fixture = JSON.parse(readFileSync(new URL("./path-walk.fixture.json", import.meta.url)));
const tree = m.buildTree();

test("every recorded path resolves as the kernel resolved it, for both users", () => {
  assert.equal(fixture.cases.length, 1405);
  assert.equal(r.RECORDED, fixture.cases.length * 2);
  const errnos = new Set();
  for (const [path, asRoot, asNobody] of fixture.cases) {
    for (const [user, want] of [["root", asRoot], ["nobody", asNobody]]) {
      const got = m.outcome(m.walk(tree, path, user));
      assert.deepEqual(got, want, `${user} ${path}`);
      if (typeof want === "string") errnos.add(want);
    }
  }
  // The fixture exercises every error the model can return.
  assert.deepEqual([...errnos].sort(), ["EACCES", "ELOOP", "ENOENT", "ENOTDIR"]);
});

test("the presets show what their labels say", () => {
  const out = Object.fromEntries(m.PRESETS.map((p) => [p.key, m.walk(tree, p.path, p.user)]));
  const end = (w) => ("node" in w.result ? w.result.node.path : w.result.error);
  assert.equal(end(out.dotdot), "/a/c/g.txt");
  assert.equal(end(out.physical), "/a/c/g.txt");
  assert.equal(end(out.absolute), "/a/c/g.txt");
  assert.equal(end(out.mount), "/a/b/f.txt");
  assert.equal(end(out.loop), "ELOOP");
  assert.equal(end(out.dangling), "ENOENT");
  assert.equal(end(out.notdir), "ENOTDIR");
  assert.equal(end(out.perm), "EACCES");
  assert.equal(end(out.blind), "/noread/r.txt");
  // The hard link: two names, one inode, link count 2.
  const f = out.mount.result.node, g = out.dotdot.result.node;
  assert.notEqual(f, g);
  assert.equal(f.ino, g.ino);
  assert.equal(f.nlink, 2);
  // The loop follows exactly MAXSYMLINKS links, then fails on the next.
  const last = out.loop.steps[out.loop.steps.length - 1];
  assert.equal(last.error, "ELOOP");
  assert.equal(last.links, 40);
  assert.equal(out.loop.steps.filter((s) => s.kind === "link" && !s.error).length, 40);
  // Crossing into fs B and back out through "..".
  assert.ok(out.mount.steps.some((s) => s.kind === "mount" && s.at.dev === "B" && s.at.ino === 2));
  assert.ok(out.mount.steps.some((s) => s.kind === "dotdot" && s.via && s.via.path === "/mnt"));
  // Every preset agrees with the kernel's recorded answer for its user, shown in the figure.
  for (const p of m.PRESETS) {
    const w = out[p.key];
    const v = r.verdict(w, w.steps.length - 1);
    assert.match(v.text, /Walk: the same\.$/, p.key);
  }
});

test("the remaining path keeps a trailing slash, and the ELOOP step names its link", () => {
  const w = m.walk(tree, "/a/b/f.txt/", "root");
  assert.deepEqual(w.steps.map((s) => s.rest), ["a/b/f.txt/", "b/f.txt/", "f.txt/", ""]);
  const loop = m.walk(tree, "/loop1", "root");
  const last = loop.steps.length - 1;
  assert.match(r.narration(tree, loop, last), /^Following “loop\d+” would be link 41 /);
});

test("the narration and verdict lines reserve the longest texts they can show", () => {
  const size = r.sizers(tree);
  for (const p of m.PRESETS) {
    for (const u of ["root", "nobody"]) {
      const w = m.walk(tree, p.path, u);
      for (let i = 0; i < w.steps.length; i++) {
        assert.ok(r.narration(tree, w, i).length <= size.say[0].length);
        assert.ok(r.verdict(w, i).text.length <= size.verdict[0].length);
      }
    }
  }
  assert.match(size.verdict.join(" "), /No kernel answer was recorded/);
  const html = r.render({ preset: "loop" });
  assert.equal((html.match(/class="pwk-sizer" aria-hidden="true"/g) || []).length, size.say.length + size.verdict.length);
});

test("the symlink limit matches the kernel's measured limit", () => {
  const measured = readFileSync(new URL("../../../../content/systems/operating-systems/storage-and-file-systems/13-files-and-directories-experiments/symlink_limit.txt", import.meta.url), "utf8");
  assert.match(measured, /chains up to 40 links open; 41 links -> ELOOP/);
  assert.equal(m.MAXSYMLINKS, 40);
});

test("the tree listing has one row per dentry and marks the current directory", () => {
  const w = m.walk(tree, "/a/b/../c/g.txt", "root");
  for (let i = 0; i < w.steps.length; i++) {
    const html = r.treeRows(tree, w, i);
    assert.equal((html.match(/<li /g) || []).length, 1 + 22);
    assert.equal((html.match(/pwk-cur/g) || []).length, 1);
    assert.ok(r.narration(tree, w, i).length > 0);
  }
});

test("render shows the whole walk as a trace, the last step chosen, with disabled controls", () => {
  const html = r.render({ preset: "mount" });
  const w = m.walk(tree, "/mnt/back/b/f.txt", "root");
  assert.match(html, /value="\/mnt\/back\/b\/f\.txt"/);
  assert.ok(!/<(button|input|select)(?![^>]*disabled)[^>]*>/.test(html));
  assert.doesNotMatch(html, /name="(first|prev|next|last)"/);
  // One trace row per step, the last one pressed.
  assert.equal((html.match(/data-step="/g) || []).length, w.steps.length);
  assert.match(html, new RegExp(`data-step="${w.steps.length - 1}" aria-pressed="true"`));
  assert.equal((html.match(/aria-pressed="true"/g) || []).length, 2); // the chosen row and the user button
  assert.match(html, /Walk: the same\./);
  assert.equal(r.render({ preset: "nonsense" }), r.render({ preset: "dotdot" }));
});

test("the trace has one row per step for every preset, and a gap only in the symlink loop", () => {
  for (const p of m.PRESETS) {
    for (const u of ["root", "nobody"]) {
      const w = m.walk(tree, p.path, u);
      const html = r.trace(w, w.steps.length - 1);
      const rows = (html.match(/data-step="/g) || []).length;
      const gap = html.match(/(\d+) more steps/);
      if (w.steps.length > r.TRACE_HEAD + r.TRACE_TAIL + 2) {
        assert.equal(p.key, "loop");
        assert.equal(rows, r.TRACE_HEAD + r.TRACE_TAIL);
        assert.equal(Number(gap[1]) + rows, w.steps.length);
      } else {
        assert.equal(rows, w.steps.length, `${p.key} ${u}`);
        assert.equal(gap, null);
      }
      // Every step has a short result, and an error step names its errno.
      for (let i = 0; i < w.steps.length; i++) {
        const a = r.action(w, i);
        assert.ok(a.length > 0 && a.length <= 70, `${p.key} step ${i}: ${a}`);
        if (w.steps[i].error) assert.match(a, new RegExp(w.steps[i].error));
      }
    }
  }
  // The symlink splice is visible in the remaining column: /x becomes a/b in front of the rest.
  const w = m.walk(tree, "/x/../c/g.txt", "root");
  const link = w.steps.findIndex((s) => s.kind === "link");
  assert.equal(w.steps[link].rest, "a/b/../c/g.txt");
  assert.match(r.action(w, link), /^follow to a\/b \(link 1\), from \/$/);
});

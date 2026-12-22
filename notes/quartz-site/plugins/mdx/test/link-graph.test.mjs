// Checks the link graph's namespace model against command sequences
// recorded on two real tmpfs mounts (record.py beside the file systems
// note: a tmpfs with a second tmpfs mounted on /mnt, commands run chrooted
// with the same system calls the model names). After every command the
// result, every name's inode (up to a consistent renaming), type, link
// count and contents, and every open descriptor's inode and link count must
// match. Also checks the build-time markup.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { load } from "./load.mjs";

const m = await load("components/link-graph/model.ts");
const r = await load("components/link-graph/render.ts");
const here = path.dirname(fileURLToPath(import.meta.url));
const fixture = JSON.parse(
  readFileSync(
    path.join(here, "../../../../content/systems/operating-systems/storage-and-file-systems/11-file-systems-overview-link-graph/fixture.json"),
    "utf8",
  ),
);

function check(seq, k) {
  const fs = new m.FS();
  // Recorded inode id <-> model inode key, kept consistent across the sequence.
  const toModel = new Map();
  const toReal = new Map();
  const same = (real, key, where) => {
    if (!toModel.has(real) && !toReal.has(key)) {
      toModel.set(real, key);
      toReal.set(key, real);
    }
    assert.equal(toModel.get(real), key, `${where}: inode identity`);
  };
  for (const [i, [cmd, res, root, names, fds, extras]] of seq.entries()) {
    const where = `seq ${k} step ${i} (${cmd})`;
    const out = fs.run(cmd);
    assert.equal(out.code, res, `${where}: result`);
    const [rootRef, rootLinks] = root.split(" ");
    same(rootRef, fs.root, where);
    assert.equal(fs.n(fs.root).nlink, Number(rootLinks), `${where}: root link count`);
    const model = fs.names();
    assert.deepEqual(
      model.map((e) => e.path),
      names.map((n) => n.split(" ")[0]),
      `${where}: names`,
    );
    names.forEach((n, j) => {
      const [, ref, kind, nlink] = n.split(" ");
      const node = fs.n(model[j].key);
      same(ref, node.key, `${where} ${model[j].path}`);
      assert.equal(node.kind[0], kind, `${where} ${model[j].path}: type`);
      assert.equal(node.nlink, Number(nlink), `${where} ${model[j].path}: link count`);
      assert.equal(ref.split(":")[0], String(node.vol), `${where}: volume`);
      const extra = extras[ref] ?? "";
      assert.equal(node.kind === "symlink" ? node.target : node.kind === "file" ? node.data : "", extra, `${where} ${model[j].path}: contents`);
    });
    const modelFds = [...fs.fds.entries()].sort((a, b) => a[0] - b[0]);
    assert.equal(modelFds.length, fds.length, `${where}: open descriptors`);
    fds.forEach((f, j) => {
      const [fd, ref, nlink] = f.split(" ");
      assert.equal(modelFds[j][0], Number(fd));
      const node = fs.n(modelFds[j][1]);
      same(ref, node.key, `${where} fd ${fd}`);
      assert.equal(node.nlink, Number(nlink), `${where} fd ${fd}: link count`);
    });
  }
}

test("fixture covers the interesting results", () => {
  const codes = new Set(fixture.flatMap((s) => s.map((st) => st[1].split(" ")[0].split(":")[0])));
  for (const c of ["ok", "fd", "data", "ENOENT", "EEXIST", "EXDEV", "EPERM", "EISDIR", "ELOOP", "EBADF"]) assert.ok(codes.has(c), c);
});

test("every recorded sequence matches the model", () => {
  fixture.forEach((seq, k) => check(seq, k));
});

test("an unlinked file stays readable through its descriptor and is freed at close", () => {
  const fs = m.initialFS();
  fs.run("open notes.txt");
  const key = fs.fds.get(3);
  assert.ok(fs.run("rm notes.txt").ok);
  assert.equal(fs.n(key).nlink, 0);
  assert.equal(fs.run("read 3").code, "data:hello\n");
  const c = fs.run("close 3");
  assert.deepEqual(c.freed, [key]);
  assert.ok(!fs.inodes.has(key));
});

test("render returns the finished figure with controls disabled", () => {
  const html = r.render();
  assert.match(html, /^<figure class="link-graph">/);
  const controls = html.match(/<(button|input)\b[^>]*>/g);
  assert.ok(controls.length >= 3);
  for (const c of controls) assert.match(c, /\bdisabled\b/, c);
});

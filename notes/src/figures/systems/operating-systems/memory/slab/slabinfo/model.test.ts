import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import host from "./host.json" with { type: "json" };
import { bytes, parse, sum } from "./model.ts";
import { rows } from "./render.ts";

const FILE = new URL("../../../../../../../content/systems/operating-systems/memory/slab-experiments/slabinfo-host.txt", import.meta.url);

test("the sample is the ten largest caches of the recorded file", () => {
  const all = parse(readFileSync(FILE, "utf8"));
  assert.deepEqual(parse(host.text).map((c) => c.name), all.slice(0, 10).map((c) => c.name));
});

test("numbers in the text", () => {
  const [top] = parse(host.text);
  assert.equal(top.name, "ext4_inode_cache");
  assert.equal(bytes(top.empty), "282 MiB");
  assert.equal(bytes(top.held - top.empty), "1.1 GiB");
});

test("odd input", () => {
  assert.deepEqual(parse(""), []);
  assert.match(rows("hello\n# name <x>"), /No cache found/);
  assert.match(rows(host.text.replace("dentry", "<b>x")), /&lt;b&gt;x/);
  assert.equal(parse(host.text.repeat(3)).length, 30);
  const c = parse("x 0 0 8 512 1 : tunables 0 0 0 : slabdata 0 0 0\ny 1 2 8 512 1 : tunables 0 0 0 : slabdata 1 1 0");
  assert.equal(sum(c, "held"), 4096);
});

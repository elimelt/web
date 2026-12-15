// Checks the CO-RE relocation figure's model against libbpf's own relocation
// logs (relo618.txt and relo68.txt beside the note, parsed into the fixture by
// btf-and-core-experiments/gen_data.py): local and target access strings,
// offsets, candidate type ids and patched immediates for every relocation on
// both kernels.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { load } from "./load.mjs";

const here = path.dirname(fileURLToPath(import.meta.url));
const logs = JSON.parse(readFileSync(path.join(here, "core-reloc.fixture.json"), "utf8"));
const model = await load("components/core-reloc/model.ts");
const view = await load("components/core-reloc/render.ts");

test("the fixture covers all nine relocations on both kernels", () => {
  for (const k of model.KERNELS) {
    assert.equal(logs[k].length, model.RELOS.length);
    logs[k].forEach((l, i) => {
      const r = model.RELOS[i];
      assert.deepEqual([l.struct, l.field, l.insn, l.kind], [r.struct, r.field, r.insn, r.kind]);
    });
  }
});

test("local specs match the access strings clang recorded", () => {
  for (const l of logs["6.18"]) {
    const r = model.RELOS.find((x) => x.field === l.field);
    const s = model.localSpec(r);
    assert.equal(s.spec, l.local_spec, l.field);
    assert.equal(s.offset, l.local_off, l.field);
    assert.equal(model.relocate(r, "6.18").localId, l.local_id);
  }
});

test("target specs, candidates and patched immediates match libbpf on each kernel", () => {
  for (const k of model.KERNELS) {
    for (const l of logs[k]) {
      const r = model.RELOS.find((x) => x.field === l.field);
      const res = model.relocate(r, k);
      assert.equal(res.targetId, l.target_id, `${k} ${l.field} candidate`);
      assert.equal(res.spec !== null, l.matched, `${k} ${l.field} matched`);
      if (l.matched) {
        assert.equal(res.spec.spec, l.target_spec, `${k} ${l.field} spec`);
        assert.equal(res.spec.offset, l.target_off, `${k} ${l.field} offset`);
      }
      assert.equal(res.before, l.imm_before, `${k} ${l.field} before`);
      assert.equal(res.imm, l.imm, `${k} ${l.field} imm`);
    }
  }
});

test("field_exists is 1 on 6.18 and 0 on 6.8", () => {
  const r = model.RELOS.find((x) => x.kind === "field_exists");
  assert.equal(model.relocate(r, "6.18").imm, 1);
  assert.equal(model.relocate(r, "6.8").imm, 0);
});

test("matching descends into anonymous members and pops a failed branch", () => {
  const ms = [
    ["a", 0, "i", "int", 4],
    ["", 32, "c", "union (anon)", 8, [["b", 0, "i", "int", 4], ["", 0, "c", "struct (anon)", 8, [["c", 32, "p", "void *", 8]]]]],
    ["d", 128, "i", "int", 4],
  ];
  const m = model.matchMember(ms, "c", "struct x");
  assert.deepEqual(m.raw, [1, 1, 0]);
  assert.equal(m.hops[m.hops.length - 1].cumulative, 8);
  assert.equal(m.compared, 3);
  const d = model.matchMember(ms, "d", "struct x");
  assert.deepEqual([d.raw, d.hops[0].cumulative, d.compared], [[2], 16, 4]);
  assert.equal(model.matchMember(ms, "zz", "struct x").found, false);
});

test("render has disabled controls, a default access and no em dashes", () => {
  const html = view.render({});
  assert.match(html, /figure class="cor"/);
  assert.ok((html.match(/<button[^>]*disabled/g) ?? []).length === model.ACCESSES.length + model.KERNELS.length);
  assert.match(html, /data-access="ppid" aria-pressed="true"/);
  assert.match(html, /2,504/);
  assert.ok(!html.includes("—"));
  for (const a of model.ACCESSES) {
    const h = view.render({ access: a.id });
    assert.ok(!h.includes("—"));
    assert.ok(!h.includes("NaN"));
  }
  assert.match(view.render({ access: "exists" }), /does not match/);
});

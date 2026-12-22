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

test("flattened layouts agree with the name search for every member, on both kernels", () => {
  // Two routes to a member's offset: the recursive name search libbpf does,
  // and a flat list of named members with anonymous members opened in place.
  let checked = 0, missing = 0;
  for (const st of model.STRUCTS) {
    const local = model.flatten(model.structIn("6.18", st).members);
    const target = model.flatten(model.structIn("6.8", st).members);
    for (const leaf of local) {
      const r = model.relocateField(st, leaf.name, "6.8");
      assert.equal(r.local.offset, leaf.offset, `${st}.${leaf.name} local`);
      const t = target.find((x) => x.name === leaf.name);
      if (!t) {
        assert.equal(r.match.found, false, `${st}.${leaf.name} should be missing`);
        missing++;
        continue;
      }
      assert.equal(r.match.hops.at(-1).cumulative, t.offset, `${st}.${leaf.name} target`);
      if (r.spec) assert.equal(r.imm, t.offset);
      checked++;
    }
    // members lie inside the struct
    for (const l of [...local, ...target]) assert.ok(l.offset >= 0 && l.offset + l.size <= Math.max(model.structIn("6.18", st).size, model.structIn("6.8", st).size));
  }
  assert.ok(checked > 300, String(checked));
  assert.ok(missing > 0);
});

test("relocateField on the program's own fields is the logged relocation", () => {
  for (const l of logs["6.8"]) {
    const r = model.relocateField(l.struct, l.field, "6.8");
    assert.equal(r.relo.insn, l.insn);
    assert.equal(r.imm, l.imm, l.field);
  }
});

test("leafAt picks the member under a byte, and the nearest one in padding", () => {
  const leaves = model.flatten(model.structIn("6.18", "task_struct").members);
  for (const l of leaves.filter((x) => x.size > 0)) {
    const got = model.leafAt(leaves, l.offset + l.size / 2);
    assert.ok(got.offset <= l.offset + l.size / 2 && got.offset + got.size > l.offset + l.size / 2, l.name);
  }
  assert.equal(model.leafAt(leaves, -5).offset, 0);
});

test("every relocated field in the code is a button, and the rest is the source", () => {
  assert.equal(model.codeText(model.CODE[4]), "o.ino = BPF_CORE_READ(t, mm, exe_file, f_inode, i_ino);");
  const html = view.codeHtml(view.stateFrom({ field: "tgid" }));
  const buttons = html.match(/<button[^>]*class="cor-tok"/g) ?? [];
  assert.equal(buttons.length, model.CODE.flat().filter((p) => typeof p === "number").length);
  // tgid is read on two lines, both through relocation 0
  assert.equal((html.match(/data-field="tgid" aria-pressed="true"/g) ?? []).length, 2);
});

test("render: a finished, disabled figure for every field, with the link or the missing mark", () => {
  const html = view.render({});
  assert.match(html, /figure class="cor"/);
  assert.match(html, /data-field="total_vm" aria-pressed="true"/);
  assert.match(html, /<select name="member" disabled>/);
  assert.ok(!/<button(?![^>]*disabled)[^>]*>/.test(html), "every button disabled");
  assert.match(html, /total_vm at 368/);
  assert.match(html, /total_vm at 264/);
  for (const r of model.RELOS) {
    const h = view.render({ field: r.field });
    assert.ok(!h.includes("—") && !h.includes("NaN") && !h.includes("undefined"), r.field);
    assert.equal((h.match(/class="cor-hit"/g) ?? []).length, r.kind === "field_exists" ? 1 : 2, r.field);
    if (r.kind === "field_exists") assert.match(h, /no member named i_atime_sec/);
    else assert.match(h, /class="cor-link"/);
  }
  // one cell per member in each bar
  const n = model.flatten(model.structIn("6.18", "task_struct").members).length + model.flatten(model.structIn("6.8", "task_struct").members).length;
  assert.equal((view.layoutSvg({ struct: "task_struct", field: "comm" }).match(/class="cor-cell/g) ?? []).length, n);
});

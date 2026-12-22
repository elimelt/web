// Checks the schema resolution figure against two references:
// - encoding-bench/evolution.json, nine schema changes run on 36,519 records
//   with the real libraries (json, protobuf, thriftpy2, fastavro): each case
//   is rebuilt as a writer and reader schema here, and the model's outcome
//   for the first record must match the recorded one, in both directions,
//   including the recorded example values;
// - schema-resolution.fixture.json, the v1 bytes and 200 random reader
//   schemas decoded by the real Python protobuf library
//   (schema-resolution.gen.py).
import assert from "node:assert/strict";
import { test } from "node:test";
import { readFileSync } from "node:fs";
import { load } from "./load.mjs";

const m = await load("components/schema-resolution/model.ts");
const { render } = await load("components/schema-resolution/render.ts");
const evolution = JSON.parse(readFileSync(new URL("../../../../content/systems/databases/foundations/encoding-bench/evolution.json", import.meta.url)));
const pb = JSON.parse(readFileSync(new URL("./schema-resolution.fixture.json", import.meta.url)));

const hex = (b) => Buffer.from(b).toString("hex");
const V1 = m.WRITER;
const field = (name, tag, type, hasDefault = false, aliases = []) => ({ name, tag, type, hasDefault, aliases });
const downloads = (tag = 11) => field("downloads", tag, "int64", true);

// v2 of each recorded case, as encoding-bench/evolution.py defines it.
const V2 = {
  "add field (with default)": [...V1, downloads()],
  "remove optional field": V1.filter((f) => f.name !== "requires_python"),
  "remove required field": V1.filter((f) => f.name !== "python_version"),
  "rename field (Avro alias)": V1.map((f) => (f.name === "size" ? field("size_bytes", 7, "int64", false, ["size"]) : f)),
  "rename field (no alias)": V1.map((f) => (f.name === "size" ? field("size_bytes", 7, "int64") : f)),
  "narrow int64 to int32": V1.map((f) => (f.name === "upload_time" ? field("upload_time", 8, "int32") : f)),
  "reuse a removed tag": V1.map((f) => (f.name === "size" ? downloads(7) : f)),
  "insert field mid-record": [V1[0], downloads(), ...V1.slice(1)],
};
const RENAMES = { size_bytes: "size" };

/** The record as written with a schema: v1 values, renamed fields carried over, downloads 12345 (as evolution.py writes). */
const recordFor = (schema) => Object.fromEntries(schema.map((f) => [f.name, f.name === "downloads" ? 12345n : m.RECORD[RENAMES[f.name] ?? f.name]]));
/** Reader fields with their origin in the writer: the same name, or a rename of it. */
const readerFor = (reader, writer) =>
  reader.map((f) => {
    const i = writer.findIndex((w) => w.name === f.name || RENAMES[w.name] === f.name || RENAMES[f.name] === w.name);
    return { ...f, origin: i < 0 || (f.name === "downloads") !== (writer[i].name === "downloads") ? null : i };
  });

const KEY = { json: "JSON", protobuf: "Protobuf", thrift: "Thrift compact", "avro-w": "Avro (writer schema known)", "avro-a": "Avro (writer schema assumed)" };
const STATUS = { ok: "ok", "silent wrong value": "wrong", error: "error" };

for (const [name, v2] of Object.entries(V2)) {
  for (const dir of ["backward", "forward"]) {
    const rec = evolution[name][dir];
    if (!rec) continue;
    test(`${name}, ${dir === "backward" ? "new reads old" : "old reads new"}`, () => {
      const writer = dir === "backward" ? V1 : v2;
      const reader = readerFor(dir === "backward" ? v2 : V1, writer);
      const results = m.resolve(reader, writer, recordFor(writer));
      for (const r of results) {
        const want = rec[KEY[r.format]];
        if (!want) continue;
        assert.equal(r.status, STATUS[want.status], `${KEY[r.format]}: ${r.error ?? ""}`);
        if (r.status === "error") assert.ok(Object.keys(want.errors).includes(r.error.split(":")[0]), `${r.error} not in ${Object.keys(want.errors)}`);
        if (r.status === "wrong" && want.example && want.ok === 0 && want.wrong === want.records) {
          for (const [k, v] of Object.entries(want.example)) {
            const i = reader.findIndex((f) => f.name === k);
            const got = r.cells[i].value;
            const norm = got instanceof Uint8Array ? hex(got) : typeof got === "bigint" ? Number(got) : got;
            if (k !== "sha256" || r.format === "avro-a") assert.deepEqual(norm, v.got, `${KEY[r.format]} ${k}`);
          }
        }
      }
    });
  }
}

test("protobuf encoding matches the Python library's bytes", () => {
  assert.equal(hex(m.encodeProtobuf(V1, m.RECORD).bytes), pb.v1_bytes);
});

test("protobuf decoding matches the Python library on random reader schemas", () => {
  const bytes = Uint8Array.from(Buffer.from(pb.v1_bytes, "hex"));
  let errors = 0;
  for (const c of pb.cases) {
    const reader = c.reader.map(([name, tag, type]) => field(name, tag, type));
    const d = m.decodeProtobuf(bytes, reader);
    if (c.error) {
      errors++;
      assert.match(d.error ?? "", /^DecodeError/, JSON.stringify(c.reader));
      continue;
    }
    assert.equal(d.error, null, JSON.stringify(c.reader));
    const got = d.values.map((v) => (v instanceof Uint8Array ? { bytes: hex(v) } : typeof v === "bigint" ? { int: v.toString() } : v));
    assert.deepEqual(got, c.values, JSON.stringify(c.reader));
  }
  assert.ok(errors > 0 && errors < pb.cases.length);
});

test("an unchanged reader reads every format correctly", () => {
  for (const r of m.resolve(m.initialReader())) assert.equal(r.status, "ok", r.format);
});

test("duplicate tags are a schema error for the tagged formats only", () => {
  const reader = m.initialReader();
  reader[1] = { ...reader[1], tag: 1 };
  const rs = m.resolve(reader);
  assert.deepEqual(rs.map((r) => r.status), ["ok", "error", "error", "ok", "ok"]);
});

test("render returns the finished figure with controls disabled", () => {
  const html = render({});
  assert.match(html, /<figure class="schema-resolution">/);
  assert.ok(!/<(select|button|input)(?![^>]*disabled)[^>]*>/.test(html), "every control starts disabled");
  assert.equal((html.match(/name="strip"/g) || []).length, 5);
});

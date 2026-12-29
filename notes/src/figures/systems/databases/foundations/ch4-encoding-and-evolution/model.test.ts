import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { V1, RECORD, avroPieces, flat, jsonBytes, jsonPieces, judge, protoPieces, readAvroAlone, readAvroKnown, readProto, type Field, type Read } from "./model.ts";

const root = new URL("../../../../../../content/systems/databases/foundations/ch4-encoding-and-evolution-experiments/libraries.json", import.meta.url);
const cases = JSON.parse(readFileSync(root, "utf8")) as { v2: [string, string, number, Field["kind"]][]; newReadsOld: Run; oldReadsNew: Run }[];
interface Run { proto: string; avro: string; readProto: Got; readAvroKnown: Got; readAvroAlone: Got }
type Got = { values?: unknown[]; error?: string };
const hex = (b: Uint8Array) => Buffer.from(b).toString("hex");
const plain = (r: Read): Got => (r.error ? { error: "x" } : { values: r.values.map((v) => (typeof v === "bigint" ? Number(v) : v)) });
const norm = (g: Got): Got => (g.error ? { error: "x" } : g);

test("bytes and results equal protobuf's and fastavro's on 400 edited schemas, both ways", () => {
  assert.equal(cases.length, 400);
  for (const c of cases) {
    const v2: Field[] = c.v2.map(([id, name, number, kind]) => ({ id, name, number, kind, added: id.startsWith("new") }));
    for (const [run, w, r] of [[c.newReadsOld, V1, v2], [c.oldReadsNew, v2, V1]] as const) {
      const where = JSON.stringify(c.v2);
      assert.equal(hex(flat(protoPieces(w))), run.proto, where);
      assert.equal(hex(flat(avroPieces(w))), run.avro, where);
      assert.deepEqual(plain(readProto(w, r)), norm(run.readProto), where);
      assert.deepEqual(plain(readAvroKnown(w, r)), norm(run.readAvroKnown), where);
      assert.deepEqual(plain(readAvroAlone(w, r)), norm(run.readAvroAlone), where);
    }
  }
});

test("JSON pieces join to JSON.stringify", () => {
  const joined = `{${jsonPieces(V1).map((p) => p.cuts.map((c) => c.text).join("")).join("")}}`;
  assert.equal(joined, JSON.stringify({ ...RECORD, size: Number(RECORD.size) }));
  assert.equal(jsonBytes(V1), joined.length);
});

const without = (id: string) => V1.filter((f) => f.id !== id);
test("the states the note describes", () => {
  const gone = without("version");
  const open = readAvroAlone(V1, gone);
  assert.deepEqual(open.values, ["pip", true, "21.2", 3n]);
  assert.equal(judge("alone", V1, gone).state, "wrong");
  assert.equal(judge("known", V1, gone).state, "right");
  assert.equal(judge("known", gone, V1).state, "error");
  assert.equal(judge("json", gone, V1).state, "error");
  assert.equal(judge("proto", gone, V1).state, "filled");
  const reuse = [...without("size"), { id: "new1", name: "downloads", number: 5, kind: "int64" as const, added: true }];
  assert.equal(judge("proto", V1, reuse).state, "wrong");
  assert.equal(judge("known", V1, reuse).state, "filled");
  const rename = V1.map((f) => (f.id === "version" ? { ...f, name: "release" } : f));
  assert.equal(judge("proto", V1, rename).state, "right");
  assert.equal(judge("alone", V1, rename).state, "right");
  assert.equal(judge("json", V1, rename).state, "error");
});

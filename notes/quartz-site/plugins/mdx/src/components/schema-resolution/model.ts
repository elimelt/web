// The schema resolution figure's model. One real PyPI record (the first of
// encoding-bench/pypi_files.jsonl.gz) is encoded with a writer's schema in
// JSON, Protocol Buffers (proto3), Thrift's compact protocol and Avro's
// binary encoding, and decoded with the reader's schema by each format's
// resolution rules, as the libraries in encoding-bench (Python protobuf,
// thriftpy2, fastavro) apply them:
//
// - JSON: application code with a fixed list of field names and defaults. A
//   missing field without a default raises KeyError; extra keys are ignored;
//   values are not type-checked.
// - Protobuf: fields are matched by tag. A field whose wire type does not
//   match the declared type is kept as an unknown field. int32 keeps the low
//   32 bits of an int64 varint; bool is any non-zero varint; a string must be
//   valid UTF-8 (DecodeError otherwise). A missing field takes its type's
//   default ("" , 0, false), or None for an `optional` field. Proto3 does not
//   write fields that hold their type's default.
// - Thrift compact: fields are matched by id and compact type; a mismatch is
//   skipped. A missing field takes its IDL default, or None.
// - Avro with the writer's schema: fields are matched by name or the reader's
//   aliases; a reader field missing from the writer takes its default, or
//   raises SchemaResolutionError; int may be promoted to long, not the
//   reverse; a writer union read as a plain type resolves per datum.
// - Avro with an assumed schema: the reader's schema decodes the writer's
//   bytes by position. Leftover bytes are ignored, as fastavro's schemaless
//   reader ignores them; a length running past the end raises EOFError.

export type FType = "string" | "opt_string" | "bytes" | "int64" | "int32" | "bool";
export const TYPES: FType[] = ["string", "opt_string", "bytes", "int64", "int32", "bool"];
export const TYPE_LABEL: Record<FType, string> = {
  string: "string",
  opt_string: "optional string",
  bytes: "bytes (32)",
  int64: "int64",
  int32: "int32",
  bool: "bool",
};

export type Value = string | Uint8Array | bigint | boolean | null;

export interface Field {
  name: string;
  tag: number;
  type: FType;
  /** The field declares a default (its type's zero value, or null). */
  hasDefault: boolean;
  /** Avro aliases: names this field had before. */
  aliases: string[];
}

/** A reader field, with the writer field it descends from (for judging values). */
export interface ReaderField extends Field {
  origin: number | null;
}

const hex = (s: string) => Uint8Array.from(s.match(/../g)!.map((h) => parseInt(h, 16)));

/** encoding-bench/schemas/record_v1.*: the same ten fields in every format. */
export const WRITER: Field[] = [
  { name: "name", tag: 1, type: "string", hasDefault: false, aliases: [] },
  { name: "version", tag: 2, type: "string", hasDefault: false, aliases: [] },
  { name: "filename", tag: 3, type: "string", hasDefault: false, aliases: [] },
  { name: "packagetype", tag: 4, type: "string", hasDefault: false, aliases: [] },
  { name: "python_version", tag: 5, type: "string", hasDefault: false, aliases: [] },
  { name: "requires_python", tag: 6, type: "opt_string", hasDefault: true, aliases: [] },
  { name: "size", tag: 7, type: "int64", hasDefault: false, aliases: [] },
  { name: "upload_time", tag: 8, type: "int64", hasDefault: false, aliases: [] },
  { name: "yanked", tag: 9, type: "bool", hasDefault: false, aliases: [] },
  { name: "sha256", tag: 10, type: "bytes", hasDefault: false, aliases: [] },
];

/** The first record of encoding-bench/pypi_files.jsonl.gz. */
export const RECORD: Record<string, Value> = {
  name: "cryptography",
  version: "0.1",
  filename: "cryptography-0.1.tar.gz",
  packagetype: "sdist",
  python_version: "source",
  requires_python: null,
  size: 13369774n,
  upload_time: 1389223059968124n,
  yanked: false,
  sha256: hex("daabc24469daea5697f623dce531ab81c54476b8213af32431cb03330937bcfb"),
};

export const initialReader = (): ReaderField[] => WRITER.map((f, i) => ({ ...f, aliases: [], origin: i }));

export function defaultValue(t: FType): Value {
  if (t === "opt_string") return null;
  if (t === "string") return "";
  if (t === "bytes") return new Uint8Array(0);
  if (t === "bool") return false;
  return 0n;
}

// ---- bytes

const enc = new TextEncoder();
const utf8 = (s: string) => enc.encode(s);
const strictDecoder = new TextDecoder("utf-8", { fatal: true });

class Out {
  bytes: number[] = [];
  spans: Span[] = [];
  push(...b: number[]) {
    this.bytes.push(...b);
  }
  mark(start: number, field: number) {
    if (this.bytes.length > start) this.spans.push({ start, end: this.bytes.length, field });
  }
}

/** A run of encoded bytes and the writer field (in encoding) or reader field (in decoding) it belongs to; -1 for framing or skipped bytes. */
export interface Span {
  start: number;
  end: number;
  field: number;
}

const M64 = (1n << 64n) - 1n;
function varint(out: Out, v: bigint) {
  let u = v & M64;
  do {
    let b = Number(u & 0x7fn);
    u >>= 7n;
    if (u) b |= 0x80;
    out.push(b);
  } while (u);
}
const zigzag = (v: bigint) => ((v << 1n) ^ (v >> 63n)) & M64;
const unzigzag = (u: bigint) => (u >> 1n) ^ -(u & 1n);

class In {
  pos = 0;
  constructor(public bytes: Uint8Array) {}
  get done() {
    return this.pos >= this.bytes.length;
  }
  byte(): number {
    if (this.pos >= this.bytes.length) throw new DecodeFail("EOFError");
    return this.bytes[this.pos++];
  }
  varint(): bigint {
    let shift = 0n;
    let v = 0n;
    for (;;) {
      const b = this.byte();
      v |= BigInt(b & 0x7f) << shift;
      if (!(b & 0x80)) return v & M64;
      shift += 7n;
    }
  }
  take(n: number): Uint8Array {
    if (n < 0 || this.pos + n > this.bytes.length) throw new DecodeFail("EOFError");
    const out = this.bytes.slice(this.pos, this.pos + n);
    this.pos += n;
    return out;
  }
}

export class DecodeFail extends Error {
  constructor(public kind: string, public detail = "") {
    super(kind);
  }
}

// ---- encoders, each over any schema whose values the record holds

export interface Encoded {
  bytes: Uint8Array;
  spans: Span[];
}

const isDefault = (v: Value) =>
  v === null || v === "" || v === false || v === 0n || (v instanceof Uint8Array && v.length === 0);

export function encodeProtobuf(schema: Field[], rec: Record<string, Value>): Encoded {
  const out = new Out();
  const order = schema.map((f, i) => [f, i] as const).sort((a, b) => a[0].tag - b[0].tag);
  for (const [f, i] of order) {
    const v = rec[f.name];
    // proto3 leaves out a non-optional field holding its default; optional is written when set.
    if (v === null || (f.type !== "opt_string" && isDefault(v))) continue;
    const start = out.bytes.length;
    if (f.type === "int64" || f.type === "int32" || f.type === "bool") {
      varint(out, BigInt(f.tag << 3));
      varint(out, typeof v === "boolean" ? (v ? 1n : 0n) : (v as bigint));
    } else {
      const b = typeof v === "string" ? utf8(v) : (v as Uint8Array);
      varint(out, BigInt((f.tag << 3) | 2));
      varint(out, BigInt(b.length));
      out.push(...b);
    }
    out.mark(start, i);
  }
  return { bytes: Uint8Array.from(out.bytes), spans: out.spans };
}

const THRIFT_TYPE: Record<FType, number> = { string: 8, opt_string: 8, bytes: 8, int64: 6, int32: 5, bool: 1 };

export function encodeThrift(schema: Field[], rec: Record<string, Value>): Encoded {
  const out = new Out();
  const order = schema.map((f, i) => [f, i] as const).sort((a, b) => a[0].tag - b[0].tag);
  let last = 0;
  for (const [f, i] of order) {
    const v = rec[f.name];
    if (v === null) continue; // optional and unset
    const start = out.bytes.length;
    const t = f.type === "bool" ? (v ? 1 : 2) : THRIFT_TYPE[f.type];
    const delta = f.tag - last;
    if (delta > 0 && delta <= 15) out.push((delta << 4) | t);
    else {
      out.push(t);
      varint(out, zigzag(BigInt(f.tag)));
    }
    last = f.tag;
    if (f.type === "int64" || f.type === "int32") varint(out, zigzag(v as bigint));
    else if (f.type !== "bool") {
      const b = typeof v === "string" ? utf8(v) : (v as Uint8Array);
      varint(out, BigInt(b.length));
      out.push(...b);
    }
    out.mark(start, i);
  }
  const stop = out.bytes.length;
  out.push(0);
  out.mark(stop, -1);
  return { bytes: Uint8Array.from(out.bytes), spans: out.spans };
}

export function encodeAvro(schema: Field[], rec: Record<string, Value>): Encoded {
  const out = new Out();
  schema.forEach((f, i) => {
    const v = rec[f.name];
    const start = out.bytes.length;
    if (f.type === "opt_string") {
      if (v === null) varint(out, zigzag(0n));
      else {
        varint(out, zigzag(1n));
        const b = utf8(v as string);
        varint(out, zigzag(BigInt(b.length)));
        out.push(...b);
      }
    } else if (f.type === "string") {
      const b = utf8(v as string);
      varint(out, zigzag(BigInt(b.length)));
      out.push(...b);
    } else if (f.type === "bytes") out.push(...(v as Uint8Array)); // fixed(32)
    else if (f.type === "bool") out.push(v ? 1 : 0);
    else varint(out, zigzag(v as bigint));
    out.mark(start, i);
  });
  return { bytes: Uint8Array.from(out.bytes), spans: out.spans };
}

const b64 = (b: Uint8Array) => {
  let s = "";
  for (const x of b) s += String.fromCharCode(x);
  return typeof btoa === "function" ? btoa(s) : Buffer.from(b).toString("base64");
};
const jsonValue = (v: Value): string =>
  v === null ? "null" : typeof v === "bigint" ? v.toString() : v instanceof Uint8Array ? JSON.stringify(b64(v)) : JSON.stringify(v);

/** JSON as encoding-bench writes it: compact, with sha256 in base64. */
export function encodeJson(schema: Field[], rec: Record<string, Value>): Encoded {
  let s = "{";
  const spans: Span[] = [];
  schema.forEach((f, i) => {
    if (i) s += ",";
    const start = utf8(s).length;
    s += `${JSON.stringify(f.name)}:${jsonValue(rec[f.name])}`;
    spans.push({ start, end: utf8(s).length, field: i });
  });
  s += "}";
  return { bytes: utf8(s), spans };
}

// ---- decoders, each returning the reader's record or an error

export interface Decoded {
  values: (Value | undefined)[];
  /** The error the library raised, if any. */
  error: string | null;
  /** Spans of the writer's bytes, by the reader field that consumed them (-1 skipped). */
  spans: Span[];
}

const MISSING = undefined;

export function schemaProblem(reader: Field[], tagged: boolean): string | null {
  const names = new Set<string>();
  for (const f of reader) {
    if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(f.name)) return `invalid name "${f.name}"`;
    if (names.has(f.name)) return `name ${f.name} used twice`;
    names.add(f.name);
  }
  if (tagged) {
    const tags = new Set<number>();
    for (const f of reader) {
      if (!(f.tag >= 1 && f.tag <= 999)) return `invalid tag ${f.tag}`;
      if (tags.has(f.tag)) return `tag ${f.tag} used twice`;
      tags.add(f.tag);
    }
  }
  return null;
}

export function decodeJson(writer: Field[], rec: Record<string, Value>, reader: Field[]): Decoded {
  const e = encodeJson(writer, rec);
  const obj = new Map(writer.map((f) => [f.name, rec[f.name]] as const));
  const values: (Value | undefined)[] = reader.map(() => MISSING);
  const byName = new Map(reader.map((f, i) => [f.name, i] as const));
  const spans = e.spans.map((s) => ({ ...s, field: byName.get(writer[s.field].name) ?? -1 }));
  for (let i = 0; i < reader.length; i++) {
    const f = reader[i];
    if (obj.has(f.name)) values[i] = obj.get(f.name)!;
    else if (f.hasDefault) values[i] = defaultValue(f.type);
    else return { values, error: `KeyError: '${f.name}'`, spans };
  }
  return { values, error: null, spans };
}

export function decodeProtobuf(bytes: Uint8Array, reader: Field[]): Decoded {
  const values: (Value | undefined)[] = reader.map((f) => (f.type === "opt_string" ? null : defaultValue(f.type)));
  const byTag = new Map(reader.map((f, i) => [f.tag, i] as const));
  const spans: Span[] = [];
  const r = new In(bytes);
  try {
    while (!r.done) {
      const start = r.pos;
      const key = Number(r.varint());
      const wire = key & 7;
      const tag = key >>> 3;
      let raw: bigint | Uint8Array;
      if (wire === 0) raw = r.varint();
      else if (wire === 2) raw = r.take(Number(r.varint()));
      else throw new DecodeFail("DecodeError", "unsupported wire type");
      const i = byTag.get(tag);
      const f = i === undefined ? null : reader[i];
      const want = f && (f.type === "int64" || f.type === "int32" || f.type === "bool" ? 0 : 2);
      if (!f || want !== wire) {
        spans.push({ start, end: r.pos, field: -1 }); // unknown field, kept and ignored
        continue;
      }
      if (f.type === "int64") values[i!] = BigInt.asIntN(64, raw as bigint);
      else if (f.type === "int32") values[i!] = BigInt.asIntN(32, raw as bigint);
      else if (f.type === "bool") values[i!] = (raw as bigint) !== 0n;
      else if (f.type === "bytes") values[i!] = raw as Uint8Array;
      else {
        try {
          values[i!] = strictDecoder.decode(raw as Uint8Array);
        } catch {
          spans.push({ start, end: r.pos, field: i! });
          throw new DecodeFail("DecodeError", `invalid UTF-8 in ${f.name}`);
        }
      }
      spans.push({ start, end: r.pos, field: i! });
    }
  } catch (e) {
    if (e instanceof DecodeFail) return { values, error: e.detail ? `${e.kind}: ${e.detail}` : e.kind, spans };
    throw e;
  }
  return { values, error: null, spans };
}

export function decodeThrift(bytes: Uint8Array, reader: Field[]): Decoded {
  const values: (Value | undefined)[] = reader.map((f) => (f.hasDefault ? defaultValue(f.type) : null));
  const byTag = new Map(reader.map((f, i) => [f.tag, i] as const));
  const spans: Span[] = [];
  const r = new In(bytes);
  let last = 0;
  try {
    for (;;) {
      const start = r.pos;
      const head = r.byte();
      if (head === 0) {
        spans.push({ start, end: r.pos, field: -1 });
        break;
      }
      const t = head & 15;
      const delta = head >> 4;
      const tag = delta ? last + delta : Number(unzigzag(r.varint()));
      last = tag;
      let raw: bigint | Uint8Array | boolean;
      if (t === 1 || t === 2) raw = t === 1;
      else if (t === 5 || t === 6) raw = unzigzag(r.varint());
      else if (t === 8) raw = r.take(Number(r.varint()));
      else throw new DecodeFail("TProtocolException", `type ${t}`);
      const i = byTag.get(tag);
      const f = i === undefined ? null : reader[i];
      const want = f && (f.type === "bool" ? [1, 2] : [THRIFT_TYPE[f.type]]);
      if (!f || !want!.includes(t)) {
        spans.push({ start, end: r.pos, field: -1 });
        continue;
      }
      if (f.type === "int64" || f.type === "int32" || f.type === "bool") values[i!] = raw as bigint | boolean;
      else if (f.type === "bytes") values[i!] = raw as Uint8Array;
      else {
        // thriftpy2 decodes a string as UTF-8 and keeps the bytes if that fails.
        try {
          values[i!] = strictDecoder.decode(raw as Uint8Array);
        } catch {
          values[i!] = raw as Uint8Array;
        }
      }
      spans.push({ start, end: r.pos, field: i! });
    }
  } catch (e) {
    if (e instanceof DecodeFail) return { values, error: e.detail ? `${e.kind}: ${e.detail}` : e.kind, spans };
    throw e;
  }
  return { values, error: null, spans };
}

/** Avro type compatibility for schema resolution (writer type, reader type). */
function avroResolves(w: FType, r: FType, datum: Value): boolean {
  if (w === r) return true;
  if (w === "int32" && r === "int64") return true; // int promotes to long
  if (w === "string" && r === "opt_string") return true; // reader union holds the writer's type
  if (w === "opt_string" && r === "string") return datum !== null; // per datum
  return false;
}

export function decodeAvroWithWriter(writer: Field[], rec: Record<string, Value>, reader: Field[]): Decoded {
  const e = encodeAvro(writer, rec);
  const values: (Value | undefined)[] = reader.map(() => MISSING);
  const match = (w: Field) => reader.findIndex((f) => f.name === w.name || f.aliases.includes(w.name));
  const spans = e.spans.map((s) => ({ ...s, field: match(writer[s.field]) }));
  // fastavro reads the writer's fields in order, then fills defaults.
  for (let wi = 0; wi < writer.length; wi++) {
    const i = match(writer[wi]);
    if (i < 0) continue;
    const v = rec[writer[wi].name];
    if (!avroResolves(writer[wi].type, reader[i].type, v))
      return { values, error: `SchemaResolutionError: ${writer[wi].name}`, spans: spans.slice(0, wi + 1) };
    values[i] = v;
  }
  for (let i = 0; i < reader.length; i++) {
    if (values[i] !== MISSING) continue;
    if (!reader[i].hasDefault) return { values, error: `SchemaResolutionError: no default for ${reader[i].name}`, spans };
    values[i] = defaultValue(reader[i].type);
  }
  return { values, error: null, spans };
}

export function decodeAvroAssumed(bytes: Uint8Array, reader: Field[]): Decoded {
  const values: (Value | undefined)[] = reader.map(() => MISSING);
  const spans: Span[] = [];
  const r = new In(bytes);
  // fastavro raises EOFError when fewer bytes remain than a length asks for
  // (a negative length included), as the recorded runs show.
  const readBytes = (): Uint8Array => r.take(Number(unzigzag(r.varint())));
  const readString = (): string => {
    const b = readBytes();
    try {
      return strictDecoder.decode(b);
    } catch {
      throw new DecodeFail("UnicodeDecodeError");
    }
  };
  let i = 0;
  try {
    for (; i < reader.length; i++) {
      const start = r.pos;
      const f = reader[i];
      if (f.type === "opt_string") {
        const k = Number(unzigzag(r.varint()));
        const branch = k < 0 ? k + 2 : k; // Python list indexing
        if (branch < 0 || branch > 1) throw new DecodeFail("IndexError");
        values[i] = branch === 0 ? null : readString();
      } else if (f.type === "string") values[i] = readString();
      else if (f.type === "bytes") values[i] = r.take(32); // fixed(32)
      else if (f.type === "bool") values[i] = r.byte() !== 0;
      else values[i] = unzigzag(r.varint());
      spans.push({ start, end: r.pos, field: i });
    }
  } catch (e) {
    if (e instanceof DecodeFail) {
      spans.push({ start: spans.length ? spans[spans.length - 1].end : 0, end: r.pos, field: i });
      return { values, error: e.kind, spans };
    }
    throw e;
  }
  if (!r.done) spans.push({ start: r.pos, end: r.bytes.length, field: -1 });
  return { values, error: null, spans };
}

// ---- judging

/** Python's ==, which the encoding-bench harness used, extended to call text equal to its UTF-8 bytes. */
export function same(a: Value, b: Value): boolean {
  if (a === null || b === null) return a === b;
  const num = (v: Value) => (typeof v === "boolean" ? (v ? 1n : 0n) : typeof v === "bigint" ? v : null);
  if (num(a) !== null && num(b) !== null) return num(a) === num(b);
  const bytes = (v: Value) => (typeof v === "string" ? utf8(v) : v instanceof Uint8Array ? v : null);
  const x = bytes(a);
  const y = bytes(b);
  if (x && y) return x.length === y.length && x.every((c, k) => c === y[k]);
  return false;
}

export type Cell = { state: "ok" | "default" | "wrong"; value: Value; expected: Value | undefined } | { state: "absent" };

export interface FormatResult {
  format: Format;
  status: "ok" | "wrong" | "error";
  error: string | null;
  cells: Cell[];
  bytes: Uint8Array;
  spans: Span[];
}

export const FORMATS = ["json", "protobuf", "thrift", "avro-w", "avro-a"] as const;
export type Format = (typeof FORMATS)[number];
export const FORMAT_LABEL: Record<Format, [string, string]> = {
  json: ["JSON", "JSON"],
  protobuf: ["Protobuf", "Proto"],
  thrift: ["Thrift compact", "Thrift"],
  "avro-w": ["Avro, writer's schema", "Avro W"],
  "avro-a": ["Avro, schema assumed", "Avro A"],
};

/** What a reader field should hold: its origin's written value, its default, or nothing. */
export function expected(writer: Field[], rec: Record<string, Value>, f: ReaderField): Value | undefined {
  if (f.origin !== null && f.origin < writer.length) return rec[writer[f.origin].name];
  return f.hasDefault ? defaultValue(f.type) : MISSING;
}

export function resolve(reader: ReaderField[], writer: Field[] = WRITER, rec: Record<string, Value> = RECORD): FormatResult[] {
  return FORMATS.map((format) => {
    const tagged = format === "protobuf" || format === "thrift";
    const problem = schemaProblem(reader, tagged);
    let enc: Encoded;
    let d: Decoded;
    if (format === "json") enc = encodeJson(writer, rec);
    else if (format === "protobuf") enc = encodeProtobuf(writer, rec);
    else if (format === "thrift") enc = encodeThrift(writer, rec);
    else enc = encodeAvro(writer, rec);
    if (problem) return { format, status: "error", error: `schema error: ${problem}`, cells: reader.map(() => ({ state: "absent" })), bytes: enc.bytes, spans: [] };
    if (format === "json") d = decodeJson(writer, rec, reader);
    else if (format === "protobuf") d = decodeProtobuf(enc.bytes, reader);
    else if (format === "thrift") d = decodeThrift(enc.bytes, reader);
    else if (format === "avro-w") d = decodeAvroWithWriter(writer, rec, reader);
    else d = decodeAvroAssumed(enc.bytes, reader);
    const cells: Cell[] = reader.map((f, i) => {
      const got = d.values[i];
      if (got === undefined || d.error) return { state: "absent" };
      const want = expected(writer, rec, f);
      if (want === undefined) return { state: "wrong", value: got, expected: want };
      const ok = same(got, want);
      return { state: ok ? (f.origin === null ? "default" : "ok") : "wrong", value: got, expected: want };
    });
    const status = d.error ? "error" : cells.some((c) => c.state === "wrong") ? "wrong" : "ok";
    return { format, status, error: d.error, cells, bytes: enc.bytes, spans: d.spans };
  });
}

// ---- edits

export function freeTag(reader: Field[]): number {
  let t = 1;
  const used = new Set(reader.map((f) => f.tag));
  while (used.has(t)) t++;
  return t;
}

export function freeName(reader: Field[]): string {
  const names = new Set(reader.map((f) => f.name));
  if (!names.has("downloads")) return "downloads";
  let k = 2;
  while (names.has(`field_${k}`)) k++;
  return `field_${k}`;
}

export const addField = (reader: ReaderField[]): ReaderField[] => [
  ...reader,
  { name: freeName(reader), tag: Math.max(11, freeTag(reader)), type: "int64", hasDefault: true, aliases: [], origin: null },
];

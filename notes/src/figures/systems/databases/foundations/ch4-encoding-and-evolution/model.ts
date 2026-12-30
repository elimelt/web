// One small record in JSON, Protocol Buffers (proto3) and Avro, and the four
// readers of the note. A field is found by its name (JSON, and Avro when the
// reader is given the writer's schema), by its number (Protobuf) or by its
// place alone (Avro without that schema). Tested against the bytes and results
// of the Python libraries in ch4-encoding-and-evolution-experiments.

export type Kind = "string" | "bool" | "int64";
export type Value = string | boolean | bigint;

export interface Field {
  /** What the field is, whatever a schema calls or numbers it. */
  id: string;
  name: string;
  number: number;
  kind: Kind;
  /** A field added in version 2 declares a default of 0; those of version 1 declare none. */
  added?: boolean;
}

export const V1: Field[] = [
  { id: "name", name: "name", number: 1, kind: "string" },
  { id: "yanked", name: "yanked", number: 2, kind: "bool" },
  { id: "version", name: "version", number: 3, kind: "string" },
  { id: "python_version", name: "python_version", number: 4, kind: "string" },
  { id: "size", name: "size", number: 5, kind: "int64" },
];

/** pip-21.2-py3-none-any.whl, from PyPI. What an added field holds is made up. */
export const RECORD: Record<string, Value> = { name: "pip", yanked: true, version: "21.2", python_version: "py3", size: 1551108n };
export const ADDED = 40000n;
export const valueOf = (f: Field, record = RECORD): Value => record[f.id] ?? ADDED;

const utf8 = new TextEncoder();
const text = new TextDecoder("utf-8", { fatal: true });
const M64 = (1n << 64n) - 1n;

export function varint(v: bigint): number[] {
  const out: number[] = [];
  let u = v & M64;
  do {
    const low = Number(u & 127n);
    u >>= 7n;
    out.push(u ? low | 128 : low);
  } while (u);
  return out;
}
const zigzag = (v: bigint): bigint => (v << 1n) ^ (v >> 63n);

/** What a byte is for: saying which field, saying how long, or the value itself. */
export type Role = "id" | "len" | "val";
/** The bytes of one field, cut by role. */
export interface Piece {
  id: string;
  cuts: { role: Role; bytes: number[] }[];
}

export function protoPieces(schema: Field[], record = RECORD): Piece[] {
  return [...schema]
    .sort((a, b) => a.number - b.number)
    .map((f) => {
      const v = valueOf(f, record);
      // proto3 doesn't write a field that holds its type's zero value.
      if (v === "" || v === false || v === 0n) return { id: f.id, cuts: [] };
      const isText = typeof v === "string";
      const key = { role: "id" as const, bytes: varint(BigInt((f.number << 3) | (isText ? 2 : 0))) };
      if (!isText) return { id: f.id, cuts: [key, { role: "val", bytes: varint(BigInt(v)) }] };
      const b = [...utf8.encode(v)];
      return { id: f.id, cuts: [key, { role: "len", bytes: varint(BigInt(b.length)) }, { role: "val", bytes: b }] };
    });
}

export function avroPieces(schema: Field[], record = RECORD): Piece[] {
  return schema.map((f) => {
    const v = valueOf(f, record);
    if (typeof v === "boolean") return { id: f.id, cuts: [{ role: "val", bytes: [v ? 1 : 0] }] };
    if (typeof v === "bigint") return { id: f.id, cuts: [{ role: "val", bytes: varint(zigzag(v)) }] };
    const b = [...utf8.encode(v)];
    return { id: f.id, cuts: [{ role: "len", bytes: varint(zigzag(BigInt(b.length))) }, { role: "val", bytes: b }] };
  });
}

/** Compact JSON, cut the same way: quotes and punctuation say where things end. */
export function jsonPieces(schema: Field[], record = RECORD): { id: string; cuts: { role: Role; text: string }[] }[] {
  return schema.map((f, i) => {
    const v = valueOf(f, record);
    const end = i < schema.length - 1 ? "," : "";
    const key = { role: "id" as const, text: `${JSON.stringify(f.name)}:` };
    const body = typeof v === "string" ? JSON.stringify(v) : String(v);
    return { id: f.id, cuts: [key, { role: "val" as const, text: body + end }] };
  });
}
export const jsonBytes = (schema: Field[], record = RECORD): number =>
  2 + jsonPieces(schema, record).reduce((s, p) => s + p.cuts.reduce((t, c) => t + utf8.encode(c.text).length, 0), 0);

export const flat = (pieces: Piece[]): Uint8Array => Uint8Array.from(pieces.flatMap((p) => p.cuts.flatMap((c) => c.bytes)));

// ---- reading

class Failure extends Error {}

class Bytes {
  at = 0;
  b: Uint8Array;
  constructor(b: Uint8Array) {
    this.b = b;
  }
  next(): number {
    if (this.at >= this.b.length) throw new Failure("the bytes ran out");
    return this.b[this.at++];
  }
  varint(): bigint {
    let v = 0n;
    for (let shift = 0n; ; shift += 7n) {
      const x = this.next();
      v |= BigInt(x & 127) << shift;
      if (x < 128) return v & M64;
    }
  }
  signed(): bigint {
    const u = this.varint();
    return (u >> 1n) ^ -(u & 1n);
  }
  take(n: bigint): Uint8Array {
    if (n < 0n || BigInt(this.at) + n > BigInt(this.b.length)) throw new Failure("the bytes ran out");
    return this.b.slice(this.at, (this.at += Number(n)));
  }
}

/** Bytes from start to end, and the reader's field they went to (null: skipped or never read). */
export interface Cut {
  start: number;
  end: number;
  field: Field | null;
}

export interface Read {
  /** By reader field, in its order. Undefined when the program stopped first. */
  values: (Value | undefined)[];
  /** Whether the reader found the field, or made its value up. */
  found: boolean[];
  error: string | null;
  bytes: Uint8Array;
  cuts: Cut[];
}

const zero = (k: Kind): Value => (k === "string" ? "" : k === "bool" ? false : 0n);

export function readProto(writer: Field[], reader: Field[], record = RECORD): Read {
  const bytes = flat(protoPieces(writer, record));
  const src = new Bytes(bytes);
  const values: Value[] = reader.map((f) => zero(f.kind));
  const found = reader.map(() => false);
  const cuts: Cut[] = [];
  while (src.at < bytes.length) {
    const start = src.at;
    const key = Number(src.varint());
    const n = src.varint();
    const raw = (key & 7) === 2 ? text.decode(src.take(n)) : n;
    const i = reader.findIndex((f) => f.number === key >> 3);
    // A known number with another shape is treated like an unknown number.
    const fits = i >= 0 && (reader[i].kind === "string") === (typeof raw === "string");
    if (fits) {
      values[i] = reader[i].kind === "bool" ? raw !== 0n : raw;
      found[i] = true;
    }
    cuts.push({ start, end: src.at, field: fits ? reader[i] : null });
  }
  return { values, found, error: null, bytes, cuts };
}

/** A program that looks each of its names up in the parsed object. */
export function readJson(writer: Field[], reader: Field[], record = RECORD): Read {
  const out: Read = { values: [], found: [], error: null, bytes: new Uint8Array(), cuts: [] };
  for (const f of reader) {
    const w = writer.find((x) => x.name === f.name);
    if (!w && !f.added) return { ...out, error: `no ${f.name}` };
    out.values.push(w ? valueOf(w, record) : 0n);
    out.found.push(!!w);
  }
  return out;
}

/** Avro's schema resolution, for fields without aliases. */
export function readAvroKnown(writer: Field[], reader: Field[], record = RECORD): Read {
  const pieces = avroPieces(writer, record);
  const cuts: Cut[] = [];
  let at = 0;
  pieces.forEach((p, i) => {
    const end = at + p.cuts.reduce((s, c) => s + c.bytes.length, 0);
    cuts.push({ start: at, end, field: reader.find((f) => f.name === writer[i].name) ?? null });
    at = end;
  });
  const out: Read = { values: [], found: [], error: null, bytes: flat(pieces), cuts };
  for (const f of reader) {
    const w = writer.find((x) => x.name === f.name);
    if (w && w.kind !== f.kind) return { ...out, error: `${f.name} has another type` };
    if (!w && !f.added) return { ...out, error: `no ${f.name}` };
    out.values.push(w ? valueOf(w, record) : 0n);
    out.found.push(!!w);
  }
  return out;
}

export function readAvroAlone(writer: Field[], reader: Field[], record = RECORD): Read {
  const bytes = flat(avroPieces(writer, record));
  const src = new Bytes(bytes);
  const out: Read = { values: [], found: [], error: null, bytes, cuts: [] };
  for (const f of reader) {
    const start = src.at;
    try {
      out.values.push(f.kind === "bool" ? src.next() !== 0 : f.kind === "int64" ? src.signed() : text.decode(src.take(src.signed())));
      out.found.push(true);
    } catch (e) {
      out.error = e instanceof Failure ? e.message : "not text";
      out.cuts.push({ start, end: bytes.length, field: f });
      return out;
    }
    out.cuts.push({ start, end: src.at, field: f });
  }
  if (src.at < bytes.length) out.cuts.push({ start: src.at, end: bytes.length, field: null });
  return out;
}

// ---- judging

export const READERS = [
  { id: "json", label: "JSON", by: "name", read: readJson },
  { id: "proto", label: "Protobuf", by: "number", read: readProto },
  { id: "known", label: "Avro, given the writer’s schema", by: "name", read: readAvroKnown },
  { id: "alone", label: "Avro, given only its own", by: "place", read: readAvroAlone },
] as const;
export type ReaderId = (typeof READERS)[number]["id"];

export interface Verdict {
  state: "right" | "filled" | "error" | "wrong" | "invalid";
  error: string | null;
  /** The reader's fields that hold something else than was written, or a value nobody wrote. */
  odd: { field: Field; value: Value }[];
  read: Read | null;
}

/** Names must be unique for everyone, numbers for Protobuf. */
export function problem(schema: Field[], reader: ReaderId): string | null {
  const twice = <T,>(xs: T[]): T | undefined => xs.find((x, i) => xs.indexOf(x) < i);
  for (const f of schema) if (!/^[A-Za-z_]\w*$/.test(f.name)) return f.name ? `“${f.name}” can’t be a name` : "a field has no name";
  const name = twice(schema.map((f) => f.name));
  if (name !== undefined) return `two fields named ${name}`;
  if (reader !== "proto") return null;
  for (const f of schema) if (!(Number.isInteger(f.number) && f.number >= 1 && f.number <= 99)) return "a number from 1 to 99 is needed";
  const number = twice(schema.map((f) => f.number));
  return number === undefined ? null : `two fields numbered ${number}`;
}

export function judge(id: ReaderId, writer: Field[], reader: Field[]): Verdict {
  const bad = problem(writer, id) ?? problem(reader, id);
  if (bad) return { state: "invalid", error: bad, odd: [], read: null };
  const read = READERS.find((r) => r.id === id)!.read(writer, reader);
  if (read.error) return { state: "error", error: read.error, odd: [], read };
  const wrong: Verdict["odd"] = [];
  const filled: Verdict["odd"] = [];
  reader.forEach((f, i) => {
    const w = writer.find((x) => x.id === f.id);
    const value = read.values[i]!;
    if (w) {
      if (value !== valueOf(w)) wrong.push({ field: f, value });
    } else (read.found[i] ? wrong : filled).push({ field: f, value });
  });
  if (wrong.length) return { state: "wrong", error: null, odd: wrong, read };
  return { state: filled.length ? "filled" : "right", error: null, odd: filled, read };
}

// Struct declarations as a C compiler for x86-64 or BPF reads them: a small
// parser, and sizes, alignments and bit-fields as the ABI lays them out.

export class CError extends Error {}

export interface Type {
  kind: "int" | "float" | "ptr" | "enum" | "array" | "struct" | "union" | "void";
  /** The tag of a struct, union or enum, or "". */
  name: string;
  size: number;
  align: number;
  signed?: boolean;
  /** _Bool holds only 0 and 1. */
  bool?: boolean;
  members?: Member[];
  of?: Type;
  length?: number;
  /** The type as written, for a label. */
  text: string;
}

export interface Member {
  name: string;
  type: Type;
  /** Offset in bits from the start of the enclosing struct. */
  bit: number;
  /** Width of a bit-field, or 0. */
  width: number;
}

const int = (size: number, signed: boolean, text: string): Type => ({ kind: "int", name: "", size, align: size, signed, text });
const VOID: Type = { kind: "void", name: "", size: 0, align: 1, text: "void" };

/** Integer and float types spelled with C's own words, in sorted order. */
const BASE: Record<string, Type> = {};
for (const [words, size, signed] of [
  ["char", 1, true],
  ["short", 2, true],
  ["int", 4, true],
  ["long", 8, true],
  ["long long", 8, true],
] as const) {
  const extra = words === "char" || words === "int" ? [""] : ["", " int"];
  for (const e of extra) {
    const key = (w: string) => w.trim().split(" ").sort().join(" ");
    BASE[key(words + e)] = BASE[key(`signed ${words}${e}`)] = int(size, signed, words);
    BASE[key(`unsigned ${words}${e}`)] = int(size, false, `unsigned ${words}`);
  }
}
BASE.signed = BASE.int;
BASE.unsigned = BASE["int unsigned"];
BASE._Bool = { ...int(1, false, "bool"), bool: true };
BASE.float = { kind: "float", name: "", size: 4, align: 4, text: "float" };
BASE.double = { kind: "float", name: "", size: 8, align: 8, text: "double" };
BASE.void = VOID;
const WORDS = new Set(Object.keys(BASE).flatMap((k) => k.split(" ")));
const QUALIFIERS = new Set(["const", "volatile", "restrict", "__rcu", "__user", "__kernel", "register"]);

const record = (kind: "struct" | "union", name: string, members: [string, Type, number?][]): Type => {
  let end = 0;
  let size = 0;
  let align = 1;
  const out: Member[] = [];
  for (const [mname, type, width] of members) {
    const unit = type.size * 8;
    let at = kind === "union" ? 0 : end;
    if (width === undefined) at = up(at, type.align * 8);
    else if (width === 0 || (at % unit) + width > unit) at = up(at, unit);
    if (width === undefined || (mname && width > 0)) align = Math.max(align, type.align);
    if (mname || width === undefined) out.push({ name: mname, type, bit: at, width: width ?? 0 });
    end = at + (width ?? unit);
    size = Math.max(size, end);
  }
  return { kind, name, size: up(Math.ceil(size / 8), align), align, members: out, text: name ? `${kind} ${name}` : kind };
};
const up = (n: number, to: number): number => Math.ceil(n / to) * to;

/** Names the kernel's headers would have brought along. */
function kernelNames(): Map<string, Type> {
  const t = new Map<string, Type>();
  const s64 = BASE["long long"];
  const s32 = BASE.int;
  for (const [bits, size] of [["8", 1], ["16", 2], ["32", 4], ["64", 8]] as const) {
    for (const u of [`u${bits}`, `__u${bits}`, `uint${bits}_t`]) t.set(u, int(size, false, u));
    for (const s of [`s${bits}`, `__s${bits}`, `int${bits}_t`]) t.set(s, int(size, true, s));
  }
  t.set("bool", BASE._Bool);
  t.set("size_t", BASE["long unsigned"]);
  t.set("cputime_t", BASE["long unsigned"]);
  t.set("ktime_t", s64);
  t.set("pid_t", s32);
  t.set("atomic_t", record("struct", "", [["counter", s32]]));
  t.set("atomic64_t", record("struct", "", [["counter", s64]]));
  t.set("struct timespec64", record("struct", "timespec64", [["tv_sec", s64], ["tv_nsec", BASE.long]]));
  const pair: [string, Type][] = [["next", pointer(VOID)], ["prev", pointer(VOID)]];
  t.set("struct list_head", record("struct", "list_head", pair));
  return t;
}
const pointer = (of: Type): Type => ({ kind: "ptr", name: "", size: 8, align: 8, of, text: `${of.text} *` });

const array = (of: Type, length: number): Type => ({ kind: "array", name: "", size: of.size * length, align: of.align, of, length, text: `${of.text}[${length}]` });

const TOKEN = /\s+|\/\/[^\n]*|\/\*[^]*?\*\/|([A-Za-z_]\w*)|(0[xX][\da-fA-F]+|\d+)|([{}[\]();:,*=])/y;
const MAX_TEXT = 20_000;
export const MAX_SIZE = 1 << 20;

/** Every struct the text defines at file scope, by tag, in order. */
export function structs(source: string): Type[] {
  if (source.length > MAX_TEXT) throw new CError("that is more C than this page reads");
  const tokens: string[] = [];
  TOKEN.lastIndex = 0;
  for (let at = 0; at < source.length; at = TOKEN.lastIndex) {
    TOKEN.lastIndex = at;
    const m = TOKEN.exec(source);
    if (!m) throw new CError(`“${source.slice(at, at + 12).split("\n")[0]}” is not something this page can read`);
    const t = m[1] ?? m[2] ?? m[3];
    if (t) tokens.push(t);
  }
  const names = kernelNames();
  const found: Type[] = [];
  let i = 0;
  let depth = 0;
  const isName = (t = "") => /^[A-Za-z_]/.test(t);
  const expect = (t: string) => {
    if (tokens[i] !== t) throw new CError(`expected “${t}” ${i < tokens.length ? `before “${tokens[i]}”` : "at the end"}`);
    i++;
  };
  const number = (): number => {
    if (!/^\d/.test(tokens[i] ?? "")) throw new CError(`expected a number${tokens[i] ? ` instead of “${tokens[i]}”` : ""}`);
    const t = tokens[i++];
    return /^0[0-7]+$/.test(t) ? parseInt(t, 8) : Number(t);
  };

  /** struct, union or enum, defined here or named. */
  function tagged(kind: "struct" | "union" | "enum"): { type: Type; tag: string } {
    i++;
    const tag = isName(tokens[i]) ? tokens[i++] : "";
    const key = `${kind} ${tag}`;
    if (tokens[i] === "{") {
      if (++depth > 12) throw new CError("the structs are nested too deeply for this page");
      const type = kind === "enum" ? enumeration(tag) : record(kind, tag, body());
      depth--;
      if (tag) {
        if (names.has(key) && !["struct timespec64", "struct list_head"].includes(key)) throw new CError(`${key} is defined twice`);
        names.set(key, type);
        if (kind === "struct") found.push(type);
      }
      return { type, tag };
    }
    if (!tag) throw new CError(`expected “{” after ${kind}`);
    return { type: names.get(key) ?? { kind, name: tag, size: -1, align: 1, text: key }, tag };
  }

  function enumeration(tag: string): Type {
    expect("{");
    while (tokens[i] !== "}") {
      if (!isName(tokens[i])) throw new CError("expected a name in the enum");
      i++;
      if (tokens[i] === "=") i++, number();
      if (tokens[i] !== "}") expect(",");
    }
    i++;
    return { kind: "enum", name: tag, size: 4, align: 4, text: tag ? `enum ${tag}` : "enum" };
  }

  function specifier(): { type: Type; tag: string; defined: boolean } {
    const words: string[] = [];
    let type: Type | null = null;
    let tag = "";
    let defined = false;
    for (;;) {
      const t = tokens[i];
      if (QUALIFIERS.has(t)) i++;
      else if (!type && !words.length && (t === "struct" || t === "union" || t === "enum")) {
        const from = i;
        ({ type, tag } = tagged(t));
        defined = tokens[from + 1] === "{" || tokens[from + 2] === "{";
      } else if (!type && WORDS.has(t)) words.push(t), i++;
      else if (!type && !words.length && names.has(t)) (type = names.get(t)!), i++;
      else break;
    }
    if (words.length) type = BASE[words.sort().join(" ")] ?? null;
    if (!type) {
      if (words.length) throw new CError(`“${words.join(" ")}” is not a type`);
      throw new CError(tokens[i] ? (isName(tokens[i]) ? `“${tokens[i]}” is not a type this page knows` : `expected a type before “${tokens[i]}”`) : "the struct ends too early");
    }
    return { type, tag, defined };
  }

  /** The members of a struct or union, between its braces. */
  function body(): [string, Type, number?][] {
    expect("{");
    const out: [string, Type, number?][] = [];
    const seen = new Set<string>();
    while (tokens[i] !== "}") {
      const { type: base, tag, defined } = specifier();
      if (tokens[i] === ";") {
        // struct { … }; and union { … }; put their members into this struct.
        if (base.members && !tag) out.push(["", base]);
        else if (!defined) throw new CError(`“${base.text};” needs a name`);
        i++;
        if (base.members && !tag) for (const n of allNames(base)) once(seen, n);
        continue;
      }
      for (;;) {
        let type = base;
        while (tokens[i] === "*" || QUALIFIERS.has(tokens[i])) {
          if (tokens[i] === "*") type = pointer(type);
          i++;
        }
        if (tokens[i] === "(") throw new CError("this page doesn’t read function pointers; use void *");
        let name = "";
        if (isName(tokens[i])) name = tokens[i++];
        else if (tokens[i] !== ":") throw new CError(tokens[i] ? `expected a name before “${tokens[i]}”` : "the struct ends too early");
        if (WORDS.has(name) || ["struct", "union", "enum"].includes(name)) throw new CError(`“${name}” can’t be a member’s name`);
        const sizes: number[] = [];
        while (tokens[i] === "[") {
          i++;
          sizes.push(tokens[i] === "]" ? 0 : number());
          expect("]");
        }
        if (type.kind === "void") throw new CError(`${name || "a member"} can’t be void`);
        if (type.size < 0) throw new CError(`${type.text} isn’t defined here`);
        for (const n of sizes.reverse()) type = array(type, n);
        if (type.size > MAX_SIZE) throw new CError(`${name} is too big for this page`);
        let width: number | undefined;
        if (tokens[i] === ":") {
          i++;
          width = number();
          if (type.kind !== "int") throw new CError(`this page only makes bit-fields out of integers`);
          if (width > (type.bool ? 1 : type.size * 8)) throw new CError(`${name || "a bit-field"} is wider than its type`);
          if (width === 0 && name) throw new CError(`${name} has no bits`);
        }
        if (name) once(seen, name);
        out.push([name, type, width]);
        if (tokens[i] !== ",") break;
        i++;
      }
      expect(";");
    }
    i++;
    return out;
  }

  while (i < tokens.length) {
    if (tokens[i] === ";") {
      i++;
    } else if (tokens[i] === "typedef") {
      i++;
      let { type } = specifier();
      while (tokens[i] === "*") (type = pointer(type)), i++;
      if (!isName(tokens[i])) throw new CError("expected a name for the typedef");
      names.set(tokens[i++], type);
      expect(";");
    } else {
      const { defined, type } = specifier();
      if (!defined && type.size >= 0) throw new CError(`expected a struct before “${tokens[i] ?? "the end"}”`);
      expect(";");
    }
  }
  for (const s of found) if (s.size > MAX_SIZE) throw new CError(`struct ${s.name} is too big for this page`);
  return found;
}

const allNames = (t: Type): string[] => t.members!.flatMap((m) => (m.name ? [m.name] : m.type.members ? allNames(m.type) : []));
function once(seen: Set<string>, name: string): void {
  if (seen.has(name)) throw new CError(`there are two members called ${name}`);
  seen.add(name);
}

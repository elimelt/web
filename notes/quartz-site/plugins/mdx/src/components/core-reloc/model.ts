// CO-RE field relocation as libbpf performs it (tools/lib/bpf/relo_core.c),
// over the member lists in data.ts. The program is core.bpf.c beside the note:
// clang compiled each BPF_CORE_READ() hop into an instruction whose immediate
// is the field's byte offset in the vmlinux.h it was built against, and
// recorded a relocation naming the struct and the access string. At load time
// libbpf:
//
//   1. parses the local access string ("0:93") against the program's BTF; the
//      leading 0 indexes the pointer as an array, each later number a member,
//      and members with names become the accessors that must be matched;
//   2. finds target candidates, structs with the same name in the kernel's BTF;
//   3. for each named accessor, scans the target struct's members in order
//      for the same name, descending into anonymous struct and union members
//      (bpf_core_match_member), and checks that the two fields' types are
//      compatible (bpf_core_fields_are_compat);
//   4. sums the bit offsets along the matched path and patches the immediate
//      with the byte offset, or for a field_exists relocation with 1 or 0.
//
// No DOM access: the tests and render.ts run this in Node.

import { DATA, type Member, type StructData } from "./data";

export type Kernel = "6.18" | "6.8";
export const KERNELS: Kernel[] = ["6.18", "6.8"];
export const KERNEL_LABEL: Record<Kernel, string> = { "6.18": "Linux 6.18 (test machine)", "6.8": "Ubuntu 6.8.0-155" };

export interface Relo {
  /** Relocation number and instruction index in core.bpf.o. */
  n: number;
  insn: number;
  kind: "byte_off" | "field_exists";
  /** The destination register of the patched `rX = imm` instruction. */
  reg: string;
  struct: string;
  field: string;
}

/** The relocations clang recorded for on_exec() in core.bpf.o (llvm-objdump -d and the .BTF.ext section). */
export const RELOS: Relo[] = [
  { n: 0, insn: 2, kind: "byte_off", reg: "r7", struct: "task_struct", field: "tgid" },
  { n: 1, insn: 13, kind: "byte_off", reg: "r1", struct: "task_struct", field: "real_parent" },
  { n: 2, insn: 28, kind: "byte_off", reg: "r1", struct: "task_struct", field: "comm" },
  { n: 3, insn: 36, kind: "byte_off", reg: "r1", struct: "task_struct", field: "mm" },
  { n: 4, insn: 43, kind: "byte_off", reg: "r1", struct: "mm_struct", field: "total_vm" },
  { n: 5, insn: 58, kind: "byte_off", reg: "r1", struct: "mm_struct", field: "exe_file" },
  { n: 6, insn: 64, kind: "byte_off", reg: "r1", struct: "file", field: "f_inode" },
  { n: 7, insn: 70, kind: "byte_off", reg: "r1", struct: "inode", field: "i_ino" },
  { n: 8, insn: 79, kind: "field_exists", reg: "r1", struct: "inode", field: "i_atime_sec" },
];

/** One line of on_exec() in core.bpf.c: text, with each relocated field given by its relocation number. */
export type CodeLine = (string | number)[];

export const CODE: CodeLine[] = [
  ["o.tgid = BPF_CORE_READ(t, ", 0, ");"],
  ["o.ppid = BPF_CORE_READ(t, ", 1, ", ", 0, ");"],
  ["BPF_CORE_READ_STR_INTO(&o.comm, t, ", 2, ");"],
  ["o.total_vm = BPF_CORE_READ(t, ", 3, ", ", 4, ");"],
  ["o.ino = BPF_CORE_READ(t, ", 3, ", ", 5, ", ", 6, ", ", 7, ");"],
  ["o.has_atime_sec = bpf_core_field_exists(struct inode, ", 8, ");"],
];

/** A line as plain source text. */
export const codeText = (line: CodeLine): string => line.map((p) => (typeof p === "number" ? RELOS[p].field : p)).join("");

/** One member on a matched path. */
export interface Hop {
  /** The containing struct, or "anonymous struct/union" for an embedded one. */
  container: string;
  index: number;
  name: string;
  type: string;
  size: number;
  bitOffset: number;
  /** Byte offset from the start of the outer struct after this hop. */
  cumulative: number;
}

export interface Match {
  found: boolean;
  /** Member indices after the leading array index, as in "0:0:32". */
  raw: number[];
  hops: Hop[];
  /** Member names compared, counting those inside anonymous members that were searched. */
  compared: number;
  /** The matched field's compatibility class, or null. */
  compat: string | null;
}

/**
 * bpf_core_match_member(): scan `members` in order; an unnamed member is an
 * embedded struct or union, searched recursively, and a named member that
 * equals `name` ends the search. The path is popped when a branch fails.
 */
export function matchMember(members: Member[], name: string, container: string, base = 0): Match {
  const out: Match = { found: false, raw: [], hops: [], compared: 0, compat: null };
  for (let i = 0; i < members.length; i++) {
    const [mname, bit, compat, type, size, kids] = members[i];
    if (!mname) {
      if (!kids) continue;
      const inner = matchMember(kids, name, type.startsWith("union") ? "anonymous union" : "anonymous struct", base + bit);
      out.compared += inner.compared;
      if (inner.found) {
        const hop: Hop = { container, index: i, name: "", type, size, bitOffset: bit, cumulative: (base + bit) / 8 };
        return { found: true, raw: [i, ...inner.raw], hops: [hop, ...inner.hops], compared: out.compared, compat: inner.compat };
      }
      continue;
    }
    out.compared += 1;
    if (mname === name) {
      const hop: Hop = { container, index: i, name: mname, type, size, bitOffset: bit, cumulative: (base + bit) / 8 };
      return { found: true, raw: [i], hops: [hop], compared: out.compared, compat };
    }
  }
  return out;
}

/** bpf_core_fields_are_compat() on the classes gen_data.py records. */
export function compatible(local: string, target: string): boolean {
  return local === target;
}

export interface Spec {
  /** The access string, "0:" followed by the member path. */
  spec: string;
  offset: number;
  match: Match;
}

export interface Result {
  relo: Relo;
  kernel: Kernel;
  localId: number;
  local: Spec;
  targetId: number;
  target: StructData;
  /** The name search in the target struct, whether or not it matched. */
  match: Match;
  /** The target's spec, or null when no candidate matched. */
  spec: Spec | null;
  /** The immediate before and after patching. */
  before: number;
  imm: number;
}

const specOf = (m: Match): Spec => ({ spec: ["0", ...m.raw].join(":"), offset: m.hops.length ? m.hops[m.hops.length - 1].cumulative : 0, match: m });

/** The local spec: the program was compiled against a vmlinux.h made from the 6.18 BTF, whose members gen_data.py checked equal the program's own. */
export function localSpec(relo: Relo): Spec {
  const s = DATA.kernels["6.18"].structs[relo.struct];
  return specOf(matchMember(s.members, relo.field, `struct ${relo.struct}`));
}

export function relocate(relo: Relo, kernel: Kernel): Result {
  const local = localSpec(relo);
  const target = DATA.kernels[kernel].structs[relo.struct];
  const m = matchMember(target.members, relo.field, `struct ${relo.struct}`);
  const ok = m.found && local.match.compat !== null && m.compat !== null && compatible(local.match.compat, m.compat);
  const spec = ok ? specOf(m) : null;
  const before = relo.kind === "field_exists" ? 1 : local.offset;
  const imm = relo.kind === "field_exists" ? (spec ? 1 : 0) : spec ? spec.offset : NaN;
  return { relo, kernel, localId: DATA.local[relo.struct], local, targetId: target.id, target, match: m, spec, before, imm };
}

export const hex = (n: number): string => `0x${n.toString(16)}`;

/** The structs the program reads, in the order its reads reach them. */
export const STRUCTS = ["task_struct", "mm_struct", "file", "inode"];

/** A named member with its byte offset from the start of the outer struct, after descending into anonymous members. */
export interface Leaf {
  name: string;
  offset: number;
  size: number;
  type: string;
  /** How many anonymous structs or unions enclose it. */
  depth: number;
}

/** Every named member of a struct in declaration order, anonymous members opened in place. */
export function flatten(members: Member[], base = 0, depth = 0): Leaf[] {
  const out: Leaf[] = [];
  for (const [name, bit, , type, size, kids] of members) {
    if (!name) {
      if (kids) out.push(...flatten(kids, base + bit, depth + 1));
      continue;
    }
    out.push({ name, offset: (base + bit) / 8, size, type, depth });
  }
  return out;
}

export const structIn = (kernel: Kernel, name: string): StructData => DATA.kernels[kernel].structs[name];

/** The program's relocation for this member, if it has one. */
export const reloFor = (struct: string, field: string): Relo | undefined => RELOS.find((r) => r.struct === struct && r.field === field);

/**
 * Relocates a read of any member of a struct the program uses: the program's
 * own relocation when it has one, otherwise the byte_off relocation clang
 * would record for a read of that member.
 */
export function relocateField(struct: string, field: string, kernel: Kernel): Result {
  const relo = reloFor(struct, field) ?? { n: -1, insn: -1, kind: "byte_off", reg: "rX", struct, field };
  return relocate(relo, kernel);
}

/** The named member that covers a byte of the struct (the first one, inside a union), or the nearest member start. */
export function leafAt(leaves: Leaf[], byte: number): Leaf {
  const inside = leaves.find((l) => byte >= l.offset && byte < l.offset + Math.max(l.size, 1));
  if (inside) return inside;
  return leaves.reduce((a, b) => (Math.abs(b.offset - byte) < Math.abs(a.offset - byte) ? b : a));
}

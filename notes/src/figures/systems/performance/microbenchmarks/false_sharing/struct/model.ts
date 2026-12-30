// A struct used by two threads, its fields spread over up to four cache lines.
// Two fields on one line cause false sharing when different threads use them
// and at least one of the two is written.

export const ROWS = 4;
export type Thread = "receiver" | "sender";
export interface Field { name: string; type: string; readers: Thread[]; writers: Thread[] }

const both: Thread[] = ["receiver", "sender"];
const counter = (name: string, by: Thread): Field => ({ name, type: "_Atomic uint64_t ", readers: [], writers: [by] });
export const FIELDS: Field[] = [
  { name: "sock", type: "struct socket *", readers: both, writers: [] },
  { name: "cfg", type: "struct config *", readers: both, writers: [] },
  counter("rx_bytes", "receiver"),
  counter("tx_bytes", "sender"),
  counter("rx_pkts", "receiver"),
  counter("tx_pkts", "sender"),
];

/** For each field, the line it is on. */
export type Layout = number[];
export const parse = (state: string): Layout => [...state].map(Number);
export const move = (at: Layout, field: number): Layout => at.map((line, i) => (i === field ? (line + 1) % ROWS : line));

export function clash(a: Field, b: Field): boolean {
  const uses = (f: Field) => [...f.readers, ...f.writers];
  return uses(a).some((t) => uses(b).some((u) => t !== u && (a.writers.includes(t) || b.writers.includes(u))));
}

export interface Line { fields: number[]; waits: boolean }
/** The used lines close up, as they do in the struct: an empty one takes no space. */
export function lines(at: Layout): Line[] {
  const all = Array.from({ length: ROWS }, (_, line) => FIELDS.map((_, i) => i).filter((i) => at[i] === line));
  return all.map((fields) => ({ fields, waits: fields.some((i) => fields.some((j) => i !== j && clash(FIELDS[i]!, FIELDS[j]!))) }));
}

export const bytes = (at: Layout): number => new Set(at).size * 64;
export const quiet = (at: Layout): boolean => lines(at).every((l) => !l.waits);

/** The declaration that gives this layout. */
export function declare(at: Layout, name = "conn"): string {
  const body = lines(at).flatMap(({ fields }) => fields.map((i, k) => `  ${k ? "" : "alignas(64) "}${FIELDS[i]!.type}${FIELDS[i]!.name};`));
  return [`struct ${name} {`, ...body, "};"].join("\n");
}

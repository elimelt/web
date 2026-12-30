// The note's tables, read from its own text. A table inside <VSheet run>
// is run: its first cell is code, the next one what the simulator prints,
// and the fence above it holds the declarations. In <VSheet run="lies"> the
// cells are: code, the value wanted, the value printed, the code to write.
export interface Row { decl: string; code: string; value: string }

const spans = (cell: string) => [...cell.matchAll(/`([^`]+)`/g)].map((m) => m[1]);

export function rows(mdx: string): Row[] {
  const out: Row[] = [];
  const block = /```systemverilog\n((?:(?!```)[\s\S])*)```\s*<VSheet run(="lies")?>([\s\S]*?)<\/VSheet>/g;
  for (const [, decl, lies, table] of mdx.matchAll(block)) {
    for (const line of table.split("\n").filter((l) => l.startsWith("|")).slice(2)) {
      const cells = line.slice(1, -1).split(/(?<!\\)\|/).map((c) => spans(c.replaceAll("\\|", "|")));
      const pairs = lies ? [[cells[0], cells[2]], [cells[3], cells[1]]] : [[cells[0], cells[1]]];
      for (const [codes, values] of pairs) {
        if (!values.length || (values.length > 1 && values.length !== codes.length)) throw new Error(`cells don't match: ${line}`);
        codes.forEach((code, i) => out.push({ decl, code, value: values[values.length > 1 ? i : 0] }));
      }
    }
  }
  return out;
}

export interface Printed { bits: number; bin: string; dec: string }

/** Does a value as written on the page (`8'd44`, `4'b0101`, `-3`, `x`) say what was printed? */
export function same(value: string, got: Printed): boolean {
  const sized = /^(\d+)'([bdh])([0-9a-fx_]+)$/i.exec(value);
  if (!sized) return value === got.dec || value === got.bin;
  const [, width, base, text] = sized;
  const digits = text.replaceAll("_", "").toLowerCase();
  if (Number(width) !== got.bits) return false;
  if (base === "b") return digits.padStart(got.bits, "0") === got.bin;
  return BigInt((base === "h" ? "0x" : "") + digits).toString(2).padStart(got.bits, "0") === got.bin;
}

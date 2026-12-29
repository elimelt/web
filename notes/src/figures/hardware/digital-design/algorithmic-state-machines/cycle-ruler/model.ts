// What four GCD circuits do in each cycle from start to ready.
// 12 and 18 in the simple one: load, b - a, a - b, and a last look.

export interface Cell {
  /** Sign in the square: which operation the edge stores, or "" when a and b only get looked at. */
  op: "load" | "sub" | "sub2" | "half" | "double" | "";
}

export const CIRCUITS = [
  { id: "split", name: "Test, then subtract", file: "gcd_split.sv" },
  { id: "together", name: "Both in one cycle", file: "gcd.sv" },
  { id: "pair", name: "Two subtractions a cycle", file: "gcd_pair.sv" },
  { id: "binary", name: "Binary", file: "gcd_bin.sv" },
] as const;

const step = (a: number, b: number): [number, number] => (a > b ? [a - b, b] : b > a ? [a, b - a] : [a, b]);

export function schedule(which: (typeof CIRCUITS)[number]["id"], a: number, b: number): Cell["op"][] {
  const out: Cell["op"][] = ["load"];
  if (which === "binary") {
    let k = 0;
    while (a !== b) {
      if (a % 2 === 0 || b % 2 === 0) {
        if (a % 2 === 0 && b % 2 === 0) k++;
        const [ea, eb] = [a % 2 === 0, b % 2 === 0];
        if (ea) a /= 2;
        if (eb) b /= 2;
        out.push("half");
      } else {
        // The subtraction and the halving of its even result are one cycle.
        if (a > b) a = (a - b) / 2;
        else b = (b - a) / 2;
        out.push("sub");
      }
    }
    out.push("");
    for (; k; k--) out.push("double");
    out.push("");
    return out;
  }
  while (a !== b) {
    if (which === "split") out.push("");
    [a, b] = step(a, b);
    if (which === "pair") {
      out.push(a === b ? "sub" : "sub2");
      [a, b] = step(a, b);
    } else out.push("sub");
  }
  out.push("");
  return out;
}

export const cycles = (which: (typeof CIRCUITS)[number]["id"], a: number, b: number): number => schedule(which, a, b).length;

/** A whole number from 1 to 255, or null. */
export function parse(text: string): number | null {
  const n = /^\s*\d{1,4}\s*$/.test(text) ? Number(text) : 0;
  return n >= 1 && n <= 255 ? n : null;
}

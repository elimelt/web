// Four-state logic as IEEE 1800 defines it for nets and gate primitives. A
// wire with several drivers resolves them pairwise (Table 6-2): equal values
// agree, z yields to any driven value, and any other pair is x. The gates
// treat z on an input as x, and a controlling input (0 into and, 1 into or)
// fixes the output whatever the other input is.

export type V4 = "0" | "1" | "x" | "z";
export type Drive = "0" | "1" | "z";

export const DRIVES: Drive[] = ["0", "1", "z"];
export const VALUES: V4[] = ["0", "1", "x", "z"];

/** Resolution of two drivers on a wire net. */
export function resolveWire(a: V4, b: V4): V4 {
  if (a === "z") return b;
  if (b === "z") return a;
  return a === b ? a : "x";
}

export function and2(a: V4, b: V4): V4 {
  if (a === "0" || b === "0") return "0";
  if (a === "1" && b === "1") return "1";
  return "x";
}

export function or2(a: V4, b: V4): V4 {
  if (a === "1" || b === "1") return "1";
  if (a === "0" && b === "0") return "0";
  return "x";
}

export function not1(a: V4): V4 {
  if (a === "0") return "1";
  if (a === "1") return "0";
  return "x";
}

export interface Inputs {
  d1: Drive;
  d2: Drive;
  b: V4;
  c: V4;
  d: V4;
}

export interface Nets {
  n: V4;
  ab: V4;
  cd: V4;
  o: V4;
  f: V4;
}

/** The AOI circuit F = ~((N & B) | (C & D)) with N the net both drivers share. */
export function evaluate(inp: Inputs): Nets {
  const n = resolveWire(inp.d1, inp.d2);
  const ab = and2(n, inp.b);
  const cd = and2(inp.c, inp.d);
  const o = or2(ab, cd);
  return { n, ab, cd, o, f: not1(o) };
}

const unknown = (v: V4) => v === "x" || v === "z";

/** Plain sentences on where an unknown value came from and where it stopped. */
export function explain(inp: Inputs, nets: Nets): string[] {
  const out: string[] = [];
  const { d1, d2 } = inp;
  if (d1 === "z" && d2 === "z") out.push("Neither driver is enabled, so N floats at Z.");
  else if (nets.n === "x") out.push(`Driver 1 drives ${d1} and driver 2 drives ${d2}: contention, so N resolves to X.`);
  else if (d1 === "z" || d2 === "z") out.push(`One driver is at Z and yields, so N takes the other driver's ${nets.n}.`);
  else out.push(`Both drivers agree on ${nets.n}, so N is ${nets.n}.`);

  const gate = (name: string, kind: "and" | "or", a: [string, V4], b: [string, V4], y: V4, yName: string) => {
    if (!unknown(a[1]) && !unknown(b[1])) return;
    const ctl = kind === "and" ? "0" : "1";
    if (!unknown(y)) {
      const which = a[1] === ctl ? a[0] : b[0];
      out.push(`${name} masks the unknown: ${which} = ${ctl} is controlling for ${kind}, so ${yName} = ${y}.`);
    } else {
      const known = unknown(a[1]) ? b : a;
      const why = unknown(known[1]) ? "both inputs are unknown" : `${known[0]} = ${known[1]} does not decide ${kind}`;
      out.push(`${name} passes the unknown on: ${why}, so ${yName} = X.`);
    }
  };
  gate("AND a1", "and", ["N", nets.n], ["B", inp.b], nets.ab, "AB");
  gate("AND a2", "and", ["C", inp.c], ["D", inp.d], nets.cd, "CD");
  gate("OR o1", "or", ["AB", nets.ab], ["CD", nets.cd], nets.o, "O");
  if (unknown(nets.o)) out.push("The inverter turns X into X, so F = X.");
  else if (unknown(nets.n) || [inp.b, inp.c, inp.d].some(unknown)) out.push(`F = ${nets.f} is known despite the unknown input.`);
  return out;
}

export const show = (v: V4): string => v.toUpperCase();

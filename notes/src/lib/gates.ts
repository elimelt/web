// Logic gate symbols for schematics, as SVG strings, with the points where
// their wires attach. A gate is placed by the middle of its input side and
// points right, or down with turn: 90. No DOM here.

export type GateKind = "and" | "or" | "xor" | "nand" | "nor" | "xnor" | "not" | "buf";
export type Point = [number, number];

export interface GateSpec {
  kind: GateKind;
  x: number;
  y: number;
  /** Number of inputs; 1 for not and buf, otherwise 2 unless given. */
  n?: number;
  w?: number;
  h?: number;
  /** Distance between neighbouring inputs. */
  pitch?: number;
  /** Bubbles on the inputs, for DeMorgan's form of a gate. */
  bubbledInputs?: boolean;
  turn?: 0 | 90;
  /** Text inside the symbol. */
  label?: string;
}

export interface Gate {
  svg: string;
  in: Point[];
  out: Point;
}

export const BUBBLE = 3.5;
const r1 = (v: number): number => Math.round(v * 10) / 10;

export function gate(g: GateSpec): Gate {
  const { kind, x, y, turn = 0, bubbledInputs = false } = g;
  const single = kind === "not" || kind === "buf";
  const n = single ? 1 : (g.n ?? 2);
  const pitch = g.pitch ?? 12;
  const w = g.w ?? (single ? 22 : 40);
  const h = g.h ?? (single ? 20 : Math.max(32, n * pitch + 4));
  const top = r1(y - h / 2);
  const end = r1(y + h / 2);
  const inverted = kind === "nand" || kind === "nor" || kind === "xnor" || kind === "not";
  const curved = kind === "or" || kind === "nor" || kind === "xor" || kind === "xnor";

  let body: string;
  if (single) body = `M${x} ${top}L${x + w} ${y}L${x} ${end}Z`;
  else if (curved) body = `M${x} ${top}Q${r1(x + w * 0.62)} ${top} ${x + w} ${y}Q${r1(x + w * 0.62)} ${end} ${x} ${end}Q${r1(x + w * 0.3)} ${y} ${x} ${top}Z`;
  else body = `M${x} ${top}H${r1(x + w / 2)}A${r1(w / 2)} ${r1(h / 2)} 0 0 1 ${r1(x + w / 2)} ${end}H${x}Z`;

  // The back of an OR is a curve, so its middle inputs reach further in.
  const back = (py: number): number => {
    const t = (py - top) / h;
    return curved ? r1(x + 2 * t * (1 - t) * w * 0.3) : x;
  };
  const inputs: Point[] = Array.from({ length: n }, (_, i) => {
    const py = r1(y + (i - (n - 1) / 2) * pitch);
    return [back(py), py];
  });
  let marks = "";
  if (kind === "xor" || kind === "xnor") marks += `<path class="gate-line" d="M${x - 5} ${top}Q${r1(x - 5 + w * 0.3)} ${y} ${x - 5} ${end}"/>`;
  const bubble = (cx: number, cy: number) => `<circle class="gate-bubble" cx="${r1(cx)}" cy="${cy}" r="${BUBBLE}"/>`;
  if (inverted) marks += bubble(x + w + BUBBLE, y);
  if (bubbledInputs) marks += inputs.map(([px, py]) => bubble(px - BUBBLE, py)).join("");

  const spin = ([px, py]: Point): Point => (turn ? [r1(x - (py - y)), r1(y + (px - x))] : [r1(px), py]);
  const tx = curved ? x + w * 0.48 : single ? x + w * 0.36 : x + w * 0.45;
  const [lx, ly] = spin([tx, y]);
  const text = g.label ? `<text class="gate-label" x="${r1(lx)}" y="${ly}" dy="0.35em" text-anchor="middle">${g.label}</text>` : "";
  const drawn = `<path class="gate-body" d="${body}"/>${marks}`;
  return {
    svg: `<g class="gate gate-${kind}">${turn ? `<g transform="rotate(90 ${x} ${y})">${drawn}</g>` : drawn}${text}</g>`,
    in: inputs.map(([px, py]) => spin([bubbledInputs ? px - 2 * BUBBLE : px, py])),
    out: spin([x + w + (inverted ? 2 * BUBBLE : 0), y]),
  };
}

/**
 * CMOS transistors in a gate: a pMOS and an nMOS for each input, and two more
 * for the inverter that a gate without a bubble needs on its output.
 * XOR and XNOR also take each input inverted; here the inverters are counted.
 */
export function transistors(kind: GateKind, n = 2): number {
  if (kind === "not") return 2;
  if (kind === "buf") return 4;
  if (kind === "xor" || kind === "xnor") return 12;
  return 2 * n + (kind === "and" || kind === "or" ? 2 : 0);
}

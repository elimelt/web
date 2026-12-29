// The machine as one drawing, 360 units wide, so that it reads at full size on
// a phone. Data runs down the page; the three long ways back run up the sides.
import { ABI, type Cycle, type Jam, type Line, bits, s32 } from "../machine/model.ts";
import { ASM } from "../machine/sum.ts";
import { esc } from "#lib/format.ts";
import { HEALTHY, type Wire, live, overruled, shown, spoiled, writes } from "./view.ts";

export const W = 360;
export const H = 562;

export const num = (v: number): string => {
  const s = s32(v);
  return Math.abs(s) < 1e6 ? String(s).replace("-", "−") : `0x${(v >>> 0).toString(16)}`;
};
export const setting = (line: Line, v: string | number): string => (line === "BrUn" ? (v ? "unsigned" : "signed") : String(v));

/** Each wire as points; a wire ends where it is used. */
export const WIRES: Record<Wire, [number, number][]> = {
  pc: [[140, 48], [140, 108]],
  "pc-a": [[140, 62], [30, 62], [30, 312], [50, 312], [50, 322]],
  plus4: [[140, 86], [232, 86]],
  "plus4-pc": [[276, 86], [322, 86], [322, 46], [262, 46]],
  "plus4-back": [[276, 86], [322, 86], [322, 510], [184, 510], [184, 522]],
  word: [[220, 129], [244, 129]],
  "rs1-field": [[140, 150], [140, 166], [84, 166], [84, 180]],
  "rs2-field": [[140, 150], [140, 166], [138, 166], [138, 180]],
  "rd-field": [[140, 150], [140, 166], [191, 166], [191, 180]],
  "imm-field": [[140, 150], [140, 166], [272, 166], [272, 180]],
  rs1: [[76, 250], [76, 322]],
  "rs1-compare": [[76, 278], [96, 278]],
  rs2: [[204, 250], [204, 322]],
  "rs2-compare": [[204, 278], [184, 278]],
  store: [[204, 312], [292, 312], [292, 474], [214, 474]],
  imm: [[250, 222], [250, 322]],
  a: [[66, 338], [66, 366]],
  b: [[226, 338], [226, 366]],
  address: [[146, 428], [146, 458]],
  "alu-back": [[146, 428], [146, 446], [60, 446], [60, 510], [112, 510], [112, 522]],
  "alu-pc": [[146, 428], [146, 446], [346, 446], [346, 22], [262, 22]],
  loaded: [[147, 500], [147, 522]],
  back: [[147, 538], [147, 552], [14, 552], [14, 236], [44, 236]],
  next: [[248, 34], [178, 34]],
};

/** Where the inputs and the output of each multiplexer are, and its outline. */
const MUX = {
  PCSel: { shape: "262,10 262,58 248,50 248,18", from: { ALU: [262, 22], "PC+4": [262, 46] }, to: [248, 34] },
  ASel: { shape: "36,322 90,322 82,338 44,338", from: { PC: [50, 322], rs1: [76, 322] }, to: [66, 338] },
  BSel: { shape: "190,322 264,322 256,338 198,338", from: { rs2: [204, 322], imm: [250, 322] }, to: [226, 338] },
  WBSel: { shape: "98,522 198,522 190,538 106,538", from: { ALU: [112, 522], Mem: [147, 522], "PC+4": [184, 522] }, to: [147, 538] },
} as Record<string, { shape: string; from: Record<string, number[]>; to: number[] }>;

/** Centre of each line's label. */
const LABEL: Record<Line, [number, number]> = {
  PCSel: [213, 17],
  ImmSel: [272, 210],
  RegWEn: [184, 213],
  BrUn: [140, 295],
  ASel: [103, 351],
  BSel: [191, 351],
  ALUSel: [146, 411],
  MemRW: [147, 488],
  WBSel: [240, 531],
};

const at = (p: number[][]) => p.map((q) => q.join()).join(" ");

function head(p: [number, number][]): string {
  const [[x0, y0], [x, y]] = p.slice(-2);
  const [dx, dy] = [Math.sign(x - x0), Math.sign(y - y0)];
  return at([[x, y], [x - 6 * dx - 3.2 * dy, y - 6 * dy - 3.2 * dx], [x - 6 * dx + 3.2 * dy, y - 6 * dy + 3.2 * dx]]);
}

const text = (x: number, y: number, cls: string, body: string, anchor = "middle") => `<text class="${cls}" x="${x}" y="${y}" text-anchor="${anchor}">${body}</text>`;
const box = (x: number, y: number, w: number, h: number) => `<rect class="unit" x="${x}" y="${y}" width="${w}" height="${h}" rx="4"/>`;

/** Roughly how wide a label is set, by its letters. */
const wide = (s: string) => [...s].reduce((n, ch) => n + (/[MW]/.test(ch) ? 9.4 : /[A-Z+–]/.test(ch) ? 7 : /[il1 r]/.test(ch) ? 3.6 : 5.9), 0);

function pill(line: Line, c: Cycle, jam: Jam): string {
  const value = shown(c, line, jam);
  const words = value === null ? "–" : setting(line, value);
  const [x, y] = LABEL[line];
  const w = wide(`${line} ${words}`) + 14;
  const cls = jam?.line === line ? "pill jam" : c.want[line] === "X" ? "pill open" : "pill";
  return `<g class="${cls}"><rect x="${x - w / 2}" y="${y - 8}" width="${w}" height="16" rx="8"/><text x="${x}" y="${y + 3.7}" text-anchor="middle">${line} <tspan>${words}</tspan></text></g>`;
}

function mux(line: Line, c: Cycle, jam: Jam): string {
  const m = MUX[line];
  const value = shown(c, line, jam);
  const arm = (v: string, cls: string) => `<polyline class="${cls}" points="${at([m.from[v], m.to])}"/>`;
  const against = jam?.line === line && overruled(c, jam);
  return `<polygon class="unit" points="${m.shape}"/>${against ? arm(String(c.want[line]), "arm asked") : ""}${value === null ? "" : arm(String(value), against ? "arm bad" : "arm")}`;
}

/** What the comparator found out for a branch: equal or not, or which is less. */
function relation(c: Cycle): string {
  if (bits(c.word, 14, 12) < 4) return c.rs1 === c.rs2 ? "=" : "≠";
  return (c.got.BrUn ? c.rs1 < c.rs2 : s32(c.rs1) < s32(c.rs2)) ? "&lt;" : "≥";
}

export function schematic(c: Cycle, jam: Jam, k: number): string {
  const on = live(c, jam);
  const bad = spoiled(c, jam, k);
  const h = HEALTHY.cycles[k];
  const rank = (w: Wire) => (bad.has(w) ? 2 : on.has(w) ? 1 : 0);
  const wires = (Object.keys(WIRES) as Wire[])
    .sort((p, q) => rank(p) - rank(q))
    .map((w) => `<g class="wire ${["idle", "on", "bad"][rank(w)]}"><polyline class="gap" points="${at(WIRES[w])}"/><polyline points="${at(WIRES[w])}"/><polygon points="${head(WIRES[w])}"/></g>`)
    .join("");
  const cls = (w: Wire, base = "num") => (bad.has(w) ? `${base} bad` : on.has(w) ? base : `${base} idle`);
  const reg = (hi: number, lo: number) => ABI[bits(c.word, hi, lo)];
  const port = (x: number, name: string, w: Wire, r: string) => text(x, 195, on.has(w) ? "port" : "port idle", on.has(w) ? `${name} <tspan>${r}</tspan>` : name);
  const branch = (c.word & 127) === 0x63;
  const rd = reg(11, 7);
  const undo = !h || !writes(h) ? "" : h.back !== c.back ? `, not ${num(h.back)}` : "";
  const write = writes(c) ? text(54, 241, cls("back", "num strong"), `${rd} ← ${num(c.back)}${bad.has("back") ? undo : ""}`, "start") : "";
  return `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(describe(c, jam))}">
${wires}
${box(102, 20, 76, 28)}${text(140, 38.5, "name", `PC <tspan class="${bad.has("pc") ? "num bad" : "num"}">${num(c.pc)}</tspan>`)}
${box(232, 74, 44, 24)}${text(254, 90.5, "name", "+ 4")}
${box(60, 108, 160, 42)}${text(140, 123, "name", "instruction memory")}${text(140, 141, "asm", esc(ASM[c.pc] ?? "another function"))}
${box(244, 116, 62, 26).replace('"unit"', '"unit decoder"')}${text(275, 133, "name", "decoder")}
${box(44, 180, 178, 70)}${port(84, "rs1", "rs1-field", reg(19, 15))}${port(138, "rs2", "rs2-field", reg(24, 20))}${port(191, "rd", "rd-field", rd)}${text(54, 217, "name", "registers", "start")}${write}
${box(238, 180, 68, 42)}${text(272, 195, "name", "immediate")}${text(256, 242, cls("imm"), on.has("imm") ? num(c.imm) : "", "start")}
${box(96, 262, 88, 44)}${text(140, 278, branch ? "num" : "name", branch ? `${num(c.rs1)} ${relation(c)} ${num(c.rs2)}` : "compare")}
${mux("PCSel", c, jam)}${mux("ASel", c, jam)}${mux("BSel", c, jam)}${mux("WBSel", c, jam)}
<polygon class="unit" points="34,366 116,366 146,384 176,366 258,366 218,428 74,428"/>
${text(74, 384, cls("a"), num(c.a))}${text(218, 384, cls("b"), num(c.b))}${text(146, 399, "name", "ALU")}
${text(153, 441, bad.has("address") || bad.has("alu-back") || bad.has("alu-pc") ? "num bad" : on.has("a") ? "num" : "num idle", num(c.y), "start")}
${box(80, 458, 134, 42)}${text(147, 473, "name", "data memory")}${text(153, 514, cls("loaded"), on.has("loaded") ? num(c.mem) : "", "start")}
${text(22, 547, "way", "back to rd", "start")}${text(236, 505, "way", "PC + 4", "start")}${text(341, 300, "way", "ALU to PC", "middle").replace("<text", '<text transform="rotate(-90 341 300)"')}
${(Object.keys(LABEL) as Line[]).map((l) => pill(l, c, jam)).join("")}
</svg>`;
}

export function describe(c: Cycle, jam: Jam): string {
  const lines = (Object.keys(LABEL) as Line[]).map((l) => `${l} ${shown(c, l, jam) === null ? "open" : setting(l, shown(c, l, jam)!)}${jam?.line === l ? " (jammed)" : ""}`);
  return `The machine running ${ASM[c.pc] ?? "an instruction outside sum"}. ${lines.join(", ")}.`;
}

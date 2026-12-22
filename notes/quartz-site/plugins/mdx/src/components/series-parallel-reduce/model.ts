// The series-parallel reduction model. A network is a set of nodes and the
// resistors between them, with two terminals A and B. The legality checks look
// only at the topology (which nodes each resistor connects and how many
// branches meet at each node), never at the drawing, and each reduction
// returns a new network so the figure can keep a history and undo.

export interface Pt {
  x: number;
  y: number;
}
export type Seg = [Pt, Pt];

export type Expr = { kind: "leaf"; name: string } | { kind: "series" | "parallel"; parts: Expr[] };

export interface Res {
  id: string;
  a: string;
  b: string;
  ohms: number;
  /** Everything drawn for this resistor: its leads and any wire it absorbed. */
  segs: Seg[];
  /** The segments drawn with a zigzag: one per original resistor, longest first. */
  bodies: Seg[];
  expr: Expr;
}

export interface Node {
  id: string;
  /** Short label drawn beside the node (A and B for the terminals). */
  label: string;
  /** Wire segments that make up the node in the drawing. */
  wires: Seg[];
  /** Where the label and junction dot go. */
  at: Pt;
}

export interface Net {
  nodes: Node[];
  res: Res[];
  terminals: [string, string];
  /** Next number for a combined resistor's name. */
  next: number;
}

export interface Step {
  name: string;
  kind: "series" | "parallel";
  of: [string, string];
  ohms: number;
  node?: string;
}

export interface Check {
  ok: boolean;
  why: string;
}

const nodeLabel = (net: Net, id: string): string => {
  const n = net.nodes.find((x) => x.id === id);
  return n ? (net.terminals.includes(id) ? `terminal ${n.label}` : `node ${n.label}`) : id;
};

export const degree = (net: Net, node: string): number =>
  net.res.reduce((k, r) => k + (r.a === node ? 1 : 0) + (r.b === node ? 1 : 0), 0);

const shared = (r: Res, s: Res): string[] => [r.a, r.b].filter((n, i, all) => (n === s.a || n === s.b) && all.indexOf(n) === i);

/** Can the two resistors be replaced by one in series? Only the topology decides. */
export function seriesCheck(net: Net, r: Res, s: Res): Check {
  const common = shared(r, s);
  if (common.length === 0) return { ok: false, why: `${r.id} and ${s.id} share no node, so they are not in series.` };
  if (common.length === 2) return { ok: false, why: `${r.id} and ${s.id} join the same two nodes: that is parallel, not series.` };
  const n = common[0];
  if (net.terminals.includes(n)) {
    return { ok: false, why: `${r.id} and ${s.id} meet at ${nodeLabel(net, n)}, where current enters or leaves the network, so their currents can differ.` };
  }
  const others = net.res.filter((x) => x.id !== r.id && x.id !== s.id && (x.a === n || x.b === n)).map((x) => x.id);
  if (others.length) {
    return {
      ok: false,
      why: `${r.id} and ${s.id} meet at ${nodeLabel(net, n)}, but ${others.join(" and ")} also ${others.length === 1 ? "connects" : "connect"} there, so current can divide: not series.`,
    };
  }
  return { ok: true, why: `${r.id} and ${s.id} meet at ${nodeLabel(net, n)} and nothing else connects there, so one current flows through both.` };
}

/** Can the two resistors be replaced by one in parallel? */
export function parallelCheck(net: Net, r: Res, s: Res): Check {
  if (shared(r, s).length === 2) return { ok: true, why: `${r.id} and ${s.id} both connect ${nodeLabel(net, r.a)} to ${nodeLabel(net, r.b)}, so they have the same voltage across them.` };
  const ends = (x: Res) => `${nodeLabel(net, x.a)} and ${nodeLabel(net, x.b)}`;
  return { ok: false, why: `${r.id} joins ${ends(r)}, ${s.id} joins ${ends(s)}; parallel needs the same two nodes.` };
}

const flatten = (kind: "series" | "parallel", parts: Expr[]): Expr => ({
  kind,
  parts: parts.flatMap((p) => (p.kind === kind ? p.parts : [p])),
});

const len = (s: Seg): number => Math.hypot(s[1].x - s[0].x, s[1].y - s[0].y);
const byLength = (segs: Seg[]): Seg[] => [...segs].sort((a, b) => len(b) - len(a));

export const seriesOhms = (a: number, b: number): number => a + b;
export const parallelOhms = (a: number, b: number): number => (a * b) / (a + b);

export function combine(net: Net, rid: string, sid: string, kind: "series" | "parallel"): { net: Net; step: Step } | null {
  const r = net.res.find((x) => x.id === rid);
  const s = net.res.find((x) => x.id === sid);
  if (!r || !s || r === s) return null;
  const check = kind === "series" ? seriesCheck(net, r, s) : parallelCheck(net, r, s);
  if (!check.ok) return null;
  const name = `R${net.next}`;
  let made: Res;
  let removed: string | undefined;
  if (kind === "series") {
    const n = shared(r, s)[0];
    const p = r.a === n ? r.b : r.a;
    const q = s.a === n ? s.b : s.a;
    const node = net.nodes.find((x) => x.id === n)!;
    removed = n;
    made = {
      id: name,
      a: p,
      b: q,
      ohms: seriesOhms(r.ohms, s.ohms),
      segs: [...r.segs, ...node.wires, ...s.segs],
      bodies: byLength([...r.bodies, ...s.bodies]),
      expr: flatten("series", [r.expr, s.expr]),
    };
  } else {
    made = { id: name, a: r.a, b: r.b, ohms: parallelOhms(r.ohms, s.ohms), segs: [...r.segs, ...s.segs], bodies: byLength([...r.bodies, ...s.bodies]), expr: flatten("parallel", [r.expr, s.expr]) };
  }
  const res: Res[] = [];
  for (const x of net.res) {
    if (x.id === rid) res.push(made);
    else if (x.id !== sid) res.push(x);
  }
  return {
    net: { ...net, res, nodes: net.nodes.filter((x) => x.id !== removed), next: net.next + 1 },
    step: { name, kind, of: [rid, sid], ohms: made.ohms, node: removed ? net.nodes.find((x) => x.id === removed)!.label : undefined },
  };
}

/** Every legal reduction available in the network. */
export function legalMoves(net: Net): Array<{ r: string; s: string; kind: "series" | "parallel" }> {
  const out: Array<{ r: string; s: string; kind: "series" | "parallel" }> = [];
  for (let i = 0; i < net.res.length; i++) {
    for (let j = i + 1; j < net.res.length; j++) {
      const r = net.res[i];
      const s = net.res[j];
      if (seriesCheck(net, r, s).ok) out.push({ r: r.id, s: s.id, kind: "series" });
      if (parallelCheck(net, r, s).ok) out.push({ r: r.id, s: s.id, kind: "parallel" });
    }
  }
  return out;
}

/** The expression in the original resistors' names. */
export function exprText(e: Expr, top = true): string {
  if (e.kind === "leaf") return e.name;
  const inner = e.parts.map((p) => exprText(p, false)).join(e.kind === "series" ? " + " : " ∥ ");
  return top ? inner : `(${inner})`;
}

// ---- Nodal analysis, the reference the reductions must reproduce.

/** Solves A x = b by Gaussian elimination with partial pivoting; null if singular. */
export function solve(A: number[][], b: number[]): number[] | null {
  const n = b.length;
  const M = A.map((row, i) => [...row, b[i]]);
  for (let c = 0; c < n; c++) {
    let p = c;
    for (let r = c + 1; r < n; r++) if (Math.abs(M[r][c]) > Math.abs(M[p][c])) p = r;
    if (Math.abs(M[p][c]) < 1e-12) return null;
    [M[c], M[p]] = [M[p], M[c]];
    for (let r = c + 1; r < n; r++) {
      const f = M[r][c] / M[c][c];
      if (f) for (let k = c; k <= n; k++) M[r][k] -= f * M[c][k];
    }
  }
  const x = new Array(n).fill(0);
  for (let r = n - 1; r >= 0; r--) {
    let s = M[r][n];
    for (let k = r + 1; k < n; k++) s -= M[r][k] * x[k];
    x[r] = s / M[r][r];
  }
  return x;
}

/**
 * Equivalent resistance between the terminals by nodal analysis: ground B,
 * inject 1 A at A, and read V(A). Nodes not connected to B are dropped, and
 * Infinity is returned if A is not connected to B.
 */
export function equivalent(net: Net): number {
  const [ta, tb] = net.terminals;
  const reach = new Set([tb]);
  for (let grew = true; grew; ) {
    grew = false;
    for (const r of net.res) {
      if (reach.has(r.a) !== reach.has(r.b)) {
        reach.add(r.a);
        reach.add(r.b);
        grew = true;
      }
    }
  }
  if (!reach.has(ta)) return Infinity;
  const ids = [...reach].filter((n) => n !== tb);
  const ix = new Map(ids.map((n, i) => [n, i]));
  const G = ids.map(() => new Array(ids.length).fill(0));
  for (const r of net.res) {
    const g = 1 / r.ohms;
    const i = ix.get(r.a);
    const j = ix.get(r.b);
    if (i !== undefined) G[i][i] += g;
    if (j !== undefined) G[j][j] += g;
    if (i !== undefined && j !== undefined) {
      G[i][j] -= g;
      G[j][i] -= g;
    }
  }
  const I = ids.map((n) => (n === ta ? 1 : 0));
  const v = solve(G, I);
  return v ? v[ix.get(ta)!] : Infinity;
}

// ---- Presets.

const P = (x: number, y: number): Pt => ({ x, y });
const seg = (x1: number, y1: number, x2: number, y2: number): Seg => [P(x1, y1), P(x2, y2)];

function resistor(id: string, a: string, b: string, ohms: number, body: Seg, leads: Seg[] = []): Res {
  return { id, a, b, ohms, bodies: [body], segs: [body, ...leads], expr: { kind: "leaf", name: id } };
}

const node = (id: string, label: string, at: Pt, wires: Seg[] = []): Node => ({ id, label, at, wires });

export interface Preset {
  label: string;
  width: number;
  height: number;
  net: Net;
}

export const presets: Record<string, Preset> = {
  ladder: {
    label: "Ladder",
    width: 600,
    height: 290,
    net: {
      terminals: ["A", "B"],
      next: 8,
      nodes: [
        node("A", "A", P(40, 60)),
        node("B", "B", P(40, 240), [seg(40, 240, 560, 240)]),
        node("n1", "1", P(170, 60)),
        node("n2", "2", P(310, 60)),
        node("n3", "3", P(450, 60), [seg(450, 60, 560, 60)]),
      ],
      res: [
        resistor("R1", "A", "n1", 100, seg(40, 60, 170, 60)),
        resistor("R2", "n1", "B", 470, seg(170, 60, 170, 240)),
        resistor("R3", "n1", "n2", 220, seg(170, 60, 310, 60)),
        resistor("R4", "n2", "B", 330, seg(310, 60, 310, 240)),
        resistor("R5", "n2", "n3", 150, seg(310, 60, 450, 60)),
        resistor("R6", "n3", "B", 680, seg(450, 60, 450, 240)),
        resistor("R7", "n3", "B", 1000, seg(560, 60, 560, 240)),
      ],
    },
  },
  bridge: {
    label: "Bridge",
    width: 600,
    height: 320,
    net: {
      terminals: ["A", "B"],
      next: 7,
      nodes: [
        node("A", "A", P(40, 150)),
        node("B", "B", P(570, 150), [seg(510, 70, 510, 290), seg(510, 150, 570, 150)]),
        node("n1", "1", P(150, 150), [seg(150, 70, 150, 230)]),
        node("n2", "2", P(330, 70)),
        node("n3", "3", P(330, 230), [seg(330, 230, 330, 290)]),
      ],
      res: [
        resistor("R0", "A", "n1", 50, seg(40, 150, 150, 150)),
        resistor("R1", "n1", "n2", 100, seg(150, 70, 330, 70)),
        resistor("R2", "n1", "n3", 220, seg(150, 230, 330, 230)),
        resistor("R5", "n2", "n3", 470, seg(330, 70, 330, 230)),
        resistor("R3", "n2", "B", 330, seg(330, 70, 510, 70)),
        resistor("R4", "n3", "B", 680, seg(330, 230, 510, 230)),
        resistor("R6", "n3", "B", 1000, seg(330, 290, 510, 290)),
      ],
    },
  },
};

export const presetNames = Object.keys(presets);

export const ohmsText = (ohms: number): string => {
  if (!Number.isFinite(ohms)) return "∞";
  if (ohms >= 1000) return `${+(ohms / 1000).toPrecision(4)} kΩ`;
  return `${+ohms.toPrecision(4)} Ω`;
};

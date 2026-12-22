// Markup for the KLEE fork tree. The build parses and symbolically executes
// the starting program, so the page shows its finished tree before any script
// runs; the client reruns the same functions on every edit.

import { esc } from "../../shared/format";
import { EXAMPLES, DEFAULT_EXAMPLE } from "./examples";
import { LOOP_BOUND, ParseError, inputRange, parse, runConcrete, type Program } from "./lang";
import { atomText, execute, symText, type Branch, type Leaf, type Result, type TreeNode } from "./symbolic";

export const BITS = 16;

export interface View {
  prog: Program;
  res: Result;
  src: string;
}

export function analyse(src: string): View | { error: string; line: number } {
  try {
    const prog = parse(src);
    return { prog, res: execute(prog, BITS), src };
  } catch (e) {
    if (e instanceof ParseError) return { error: e.message, line: e.line };
    throw e;
  }
}

// ---- Numbers.

const group = (n: number) => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ",");

function big(n: number): string {
  if (n < 1e6) return group(Math.round(n));
  if (n < 1e9) return `${(n / 1e6).toPrecision(2)} million`;
  return `${(n / 1e9).toPrecision(2)} billion`;
}

/** The chance that one uniformly random input reaches a leaf. */
export function odds(count: number, domain: number): string {
  const p = count / domain;
  if (p === 1) return "100%";
  if (p >= 0.995) return ">99%";
  if (p >= 0.01) return `${(p * 100).toPrecision(2)}%`;
  return `1 in ${big(domain / count)}`;
}

const minus = (v: number) => (v < 0 ? `−${-v}` : String(v));
const inputs = (prog: Program, model: number[]) => prog.params.map((p, i) => `${p} = ${minus(model[i])}`).join(", ");

// ---- Tree layout.

const LEAF_W = 116;
const LEAF_H = 58;
const BR_W = 118;
const BR_H = 26;
const STUB_W = 70;
const STUB_H = 22;
const GAP = 10;
const LEVEL = 82;
const TOP = 10;

interface Placed {
  x: number;
  y: number;
  w: number;
  h: number;
  node: TreeNode | null;
  stub?: string;
  parent: Placed | null;
  edge: string;
  children: Placed[];
}

const EDGE: Record<Branch["kind"], [string, string]> = {
  if: ["true", "false"],
  while: ["loop", "exit"],
  and: ["true", "false"],
  or: ["true", "false"],
  div: ["zero", "≠ 0"],
  assert: ["fails", "holds"],
};

function layout(root: TreeNode): { all: Placed[]; width: number; height: number } {
  const all: Placed[] = [];
  let cursor = 0;
  let depthMax = 0;
  const place = (node: TreeNode | null, stub: string | undefined, depth: number, parent: Placed | null, edge: string): Placed => {
    depthMax = Math.max(depthMax, depth);
    const p: Placed = { x: 0, y: TOP + depth * LEVEL, w: 0, h: 0, node, stub, parent, edge, children: [] };
    all.push(p);
    if (!node) {
      p.w = STUB_W;
      p.h = STUB_H;
      p.x = cursor + STUB_W / 2 + GAP / 2;
      cursor += STUB_W + GAP;
    } else if (node.k === "leaf") {
      p.w = LEAF_W;
      p.h = LEAF_H;
      p.x = cursor + LEAF_W / 2 + GAP / 2;
      cursor += LEAF_W + GAP;
    } else {
      p.w = BR_W;
      p.h = BR_H;
      const [t, f] = EDGE[node.kind];
      node.sides.forEach((side, i) => {
        const label = i === 0 ? t : f;
        p.children.push("node" in side ? place(side.node, undefined, depth + 1, p, label) : place(null, side.pruned, depth + 1, p, label));
      });
      p.x = (p.children[0].x + p.children[p.children.length - 1].x) / 2;
    }
    return p;
  };
  place(root, undefined, 0, null, "");
  return { all, width: cursor, height: TOP + depthMax * LEVEL + LEAF_H + 8 };
}

const OUTCOME: Record<string, (l: Leaf) => string> = {
  return: (l) => `return ${minus((l.outcome as { v: number }).v)}`,
  end: () => "end",
  abort: () => "abort()",
  assert: () => "assert fails",
  divzero: () => "÷ by zero",
  loopbound: () => "loop bound",
  unexplored: () => "not explored",
};

const clip = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);

function branchText(b: Branch): string {
  if (b.kind === "div") return `÷ ${b.text}: zero?`;
  if (b.kind === "assert") return `assert(${b.text})`;
  if (b.kind === "while") return `while (${b.text})`;
  return b.text;
}

export function treeSvg(v: View, selected: number | null): string {
  const { all, width, height } = layout(v.res.root);
  const shift = 0;
  const W = width;
  const onPath = new Set<Placed>();
  const sel = all.find((p) => p.node && p.node.id === selected) ?? null;
  for (let p = sel; p; p = p.parent) onPath.add(p);
  const parts: string[] = [];
  for (const p of all) {
    if (!p.parent) continue;
    const x1 = p.parent.x + shift;
    const y1 = p.parent.y + p.parent.h;
    const x2 = p.x + shift;
    const y2 = p.y;
    const cls = `klee-fork-tree-edge${p.node ? "" : " klee-fork-tree-pruned"}${onPath.has(p) ? " klee-fork-tree-hot" : ""}`;
    parts.push(`<path class="${cls}" d="M${x1} ${y1} C${x1} ${(y1 + y2) / 2} ${x2} ${(y1 + y2) / 2} ${x2} ${y2}"/>`);
    const lx = x1 + (x2 - x1) * 0.12 + (x2 < x1 ? -8 : 8);
    parts.push(`<text class="klee-fork-tree-elabel" x="${lx}" y="${y1 + 15}" text-anchor="${x2 < x1 ? "end" : "start"}">${esc(p.edge)}</text>`);
  }
  for (const p of all) {
    const x = p.x + shift;
    const left = x - p.w / 2;
    if (!p.node) {
      const word = p.stub === "unsat" ? "infeasible" : "solver gave up";
      parts.push(
        `<g class="klee-fork-tree-stub"><rect x="${left}" y="${p.y}" width="${p.w}" height="${p.h}" rx="4"/><text x="${x}" y="${p.y + 15}" text-anchor="middle">${word}</text></g>`,
      );
      continue;
    }
    const n = p.node;
    const isSel = n.id === selected;
    if (n.k === "branch") {
      const label = `Branch at line ${n.line}: ${branchText(n)}. Path condition so far: ${n.pc.length ? n.pc.map((a) => atomText(a, v.prog.params)).join(" and ") : "true"}.`;
      parts.push(
        `<g class="klee-fork-tree-node klee-fork-tree-branch${isSel ? " klee-fork-tree-sel" : ""}" data-id="${n.id}" tabindex="0" role="button" aria-pressed="${isSel}" aria-label="${esc(label)}">`,
        `<rect x="${left}" y="${p.y}" width="${p.w}" height="${p.h}" rx="13"/>`,
        `<text class="klee-fork-tree-line" x="${left + 8}" y="${p.y + 17}">L${n.line}</text>`,
        `<text class="klee-fork-tree-cond" x="${x + 9}" y="${p.y + 17}" text-anchor="middle">${esc(clip(branchText(n), 14))}</text>`,
        `</g>`,
      );
    } else {
      const tone = n.bug ? " klee-fork-tree-bug" : n.outcome.k === "unexplored" ? " klee-fork-tree-unx" : "";
      const inp = n.model ? clip(inputs(v.prog, n.model).replace(/ = /g, "=").replace(", ", " "), 18) : "";
      const share = n.count !== null && n.outcome.k !== "unexplored" ? odds(n.count, v.res.domain) : "";
      const label = `${OUTCOME[n.outcome.k](n)}${n.model ? ` with ${inputs(v.prog, n.model)}` : ""}${share ? `; ${share} of random inputs reach it` : ""}.`;
      parts.push(
        `<g class="klee-fork-tree-node klee-fork-tree-leaf${tone}${isSel ? " klee-fork-tree-sel" : ""}" data-id="${n.id}" tabindex="0" role="button" aria-pressed="${isSel}" aria-label="${esc(label)}">`,
        `<rect x="${left}" y="${p.y}" width="${p.w}" height="${p.h}" rx="4"/>`,
        `<text class="klee-fork-tree-out" x="${x}" y="${p.y + 17}" text-anchor="middle">${esc(OUTCOME[n.outcome.k](n))}</text>`,
        `<text class="klee-fork-tree-inp" x="${x}" y="${p.y + 34}" text-anchor="middle">${esc(inp)}</text>`,
        `<text class="klee-fork-tree-odds" x="${x}" y="${p.y + 50}" text-anchor="middle">${esc(share)}</text>`,
        `</g>`,
      );
    }
  }
  return `<svg class="klee-fork-tree-svg" width="${W}" height="${height}" viewBox="0 0 ${W} ${height}" role="group" aria-label="Fork tree: ${v.res.leaves.length} paths.">${parts.join("")}</svg>`;
}

export function status(v: View): string {
  const leaves = v.res.leaves.filter((l) => l.outcome.k !== "unexplored");
  const bugs = leaves.filter((l) => l.bug).length;
  const pl = (n: number, w: string, ws = `${w}s`) => `${n} ${n === 1 ? w : ws}`;
  const range = inputRange(BITS);
  const one = v.prog.params.length === 1;
  const dom = one ? `all ${group(v.res.domain)} inputs` : `all ${big(v.res.domain)} input pairs`;
  let s = `${pl(leaves.length, "path")}, ${pl(bugs, "bug")}, ${pl(v.res.queries, "solver query", "solver queries")}. The leaves split ${dom} (${one ? "the input runs" : "each input runs"} from −${group(-range[0])} to ${group(range[1])}).`;
  if (v.res.truncated) s += ` Exploration stopped after ${leaves.length} paths; the rest are marked not explored.`;
  return s;
}

const code = (s: string) => `<code>${esc(s)}</code>`;

function pcText(v: View, atoms: Leaf["pc"]): string {
  return atoms.length ? atoms.map((a) => code(atomText(a, v.prog.params))).join(" ∧ ") : code("true");
}

export function detail(v: View, selected: number | null): string {
  const lines = v.src.split("\n");
  const node: TreeNode | undefined =
    v.res.leaves.find((l) => l.id === selected) ?? v.res.branches.find((b) => b.id === selected);
  if (!node) return `<p>Select a node of the tree to see its path condition.</p>`;
  if (node.k === "branch") {
    const [t, f] = EDGE[node.kind];
    const verdict = (i: number) => {
      const s = node.sides[i];
      return "node" in s ? "feasible" : s.pruned === "unsat" ? "infeasible, pruned" : "unknown (solver budget), not explored";
    };
    return [
      `<p><strong>Line ${node.line}</strong>: ${code((lines[node.line - 1] ?? "").trim())}</p>`,
      `<p>Path condition on arrival: ${pcText(v, node.pc)}</p>`,
      `<p>Solver: “${t}” side ${verdict(0)}; “${f}” side ${verdict(1)}.</p>`,
    ].join("");
  }
  if (node.outcome.k === "unexplored") return `<p>This state was not explored: the tree stops at a limit on the number of paths.</p>`;
  const where = "line" in node.outcome ? `<strong>Line ${node.outcome.line}</strong>: ${code((lines[node.outcome.line - 1] ?? "").trim())}<br>` : "";
  const out = [`<p>${where}Outcome: <strong>${esc(OUTCOME[node.outcome.k](node))}</strong>${node.value && node.value.k !== "c" ? `, the value ${code(symText(node.value, v.prog.params))}` : ""}.</p>`];
  out.push(`<p>Path condition: ${pcText(v, node.pc)}</p>`);
  if (node.model) {
    const replay = runConcrete(v.prog, node.model);
    const same = replay.decisions.length === node.decisions.length && replay.decisions.every((d, i) => d[0] === node.decisions[i][0] && d[1] === node.decisions[i][1]);
    out.push(`<p>Solver's input: ${code(inputs(v.prog, node.model))}. Replayed on the concrete interpreter, it ${same ? "takes this path" : "takes a different path"}.</p>`);
  }
  if (node.count !== null) {
    const tries = v.res.domain / node.count;
    out.push(
      `<p>${group(node.count)} of ${v.prog.params.length === 1 ? group(v.res.domain) : big(v.res.domain)} inputs reach this leaf (${odds(node.count, v.res.domain)}), so random testing needs ${tries < 1.5 ? "one try" : `${big(tries)} tries on average`} to reach it.</p>`,
    );
  }
  return out.join("");
}

export function defaultSelection(v: View): number | null {
  return (v.res.leaves.find((l) => l.bug) ?? v.res.leaves[0])?.id ?? null;
}

export function render(props: { example?: string } = {}): string {
  const name = props.example && EXAMPLES[props.example] ? props.example : DEFAULT_EXAMPLE;
  const src = EXAMPLES[name].src;
  const v = analyse(src) as View;
  const sel = defaultSelection(v);
  const options = Object.entries(EXAMPLES)
    .map(([k, e]) => `<option value="${k}"${k === name ? " selected" : ""}>${esc(e.label)}</option>`)
    .join("");
  const rows = Math.max(7, src.split("\n").length + 1);
  return `<figure class="klee-fork-tree" data-example="${name}">
<div class="klee-fork-tree-bar"><label>Start from <select name="example" disabled>${options}</select></label><span class="klee-fork-tree-hint">or edit the code</span></div>
<textarea name="src" class="klee-fork-tree-src" rows="${rows}" spellcheck="false" autocapitalize="off" autocomplete="off" aria-label="Program to execute symbolically" disabled>${esc(src)}</textarea>
<p class="klee-fork-tree-status" data-part="status" aria-live="polite">${status(v)}</p>
<div class="klee-fork-tree-scroll" data-part="tree">${treeSvg(v, sel)}</div>
<div class="klee-fork-tree-detail" data-part="detail">${detail(v, sel)}</div>
<figcaption>Symbolic execution runs in the page on every edit: each branch on an input forks the state after a solver query, infeasible sides are pruned, and each leaf shows the input the solver chose and the share of uniformly random inputs that reach it, counted exactly. The language has int locals, <code>if</code>/<code>else</code>, <code>while</code> (at most ${LOOP_BOUND} iterations per path), <code>return</code>, <code>abort()</code> and <code>assert()</code>; inputs are 16-bit, arithmetic 32-bit. Select a node for its path condition.</figcaption>
</figure>`;
}

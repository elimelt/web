// Markup for the shell descriptor tables. The build parses and plans the
// starting command line and draws every process's table with the controls
// disabled; the client replans and redraws after every keystroke and every
// choice of a call in a process's list.

import { esc } from "../../shared/format";
import { callText, describeObj, EXAMPLES, parse, plan, visible, type Mode, type Obj, type Plan, type Table } from "./model";

export interface Props {
  line?: unknown;
  mode?: unknown;
}

export interface State {
  text: string;
  mode: Mode;
  plan: Plan;
  /** Per process, the index of the call after which its table is drawn; -1 is its starting table. */
  step: number[];
  error: string;
}

export const DEFAULT_LINE = "cat < in.txt | wc -l > count.txt";

/** Children are drawn at their exec; the shell after its last fork-time call, before it waits. */
export function defaultSteps(p: Plan): number[] {
  return p.procs.map((proc, i) => {
    if (i > 0) return proc.calls.length - 1;
    const firstWait = proc.calls.findIndex((c) => c.call === "wait");
    return (firstWait < 0 ? proc.calls.length : firstWait) - 1;
  });
}

export function makeState(text: string, mode: Mode, previous?: State): State {
  const parsed = parse(text);
  if (!parsed.ok) {
    if (previous) return { ...previous, text, mode, error: parsed.why };
    const fallback = plan((parse(DEFAULT_LINE) as { ok: true; line: never }).line, mode);
    return { text, mode, plan: fallback, step: defaultSteps(fallback), error: parsed.why };
  }
  const p = plan(parsed.line, mode);
  return { text, mode, plan: p, step: defaultSteps(p), error: "" };
}

export const tableAt = (s: State, proc: number): Table => s.plan.tables[proc][s.step[proc] + 1];

// ---- The diagram, in two layouts.

export type Layout = "wide" | "narrow";
const GEO = {
  wide: { W: 640, boxX: 8, boxW: 236, resX: 420, resW: 212, row: 19, head: 24, font: 12 },
  narrow: { W: 360, boxX: 4, boxW: 150, resX: 222, resW: 134, row: 21, head: 26, font: 13 },
};

const FD_NAME: Record<number, string> = { 0: "stdin", 1: "stdout", 2: "stderr" };

interface Node {
  key: string;
  label: string;
  kind: Obj["kind"];
  ports: { id: string; label: string }[];
}

function nodesFor(s: State): Node[] {
  const used = new Map<string, Obj>();
  s.plan.procs.forEach((_, p) => {
    const t = tableAt(s, p);
    for (const fd of visible(t)) used.set(t.get(fd)!.id, t.get(fd)!);
  });
  const nodes: Node[] = [];
  const seenPipe = new Set<number>();
  for (const o of s.plan.objects) {
    if (o.kind === "pipe") {
      if (seenPipe.has(o.pipe)) continue;
      if (!used.has(`pipe${o.pipe}r`) && !used.has(`pipe${o.pipe}w`)) continue;
      seenPipe.add(o.pipe);
      nodes.push({ key: `pipe${o.pipe}`, label: `pipe ${o.pipe}`, kind: "pipe", ports: [{ id: `pipe${o.pipe}w`, label: "write end" }, { id: `pipe${o.pipe}r`, label: "read end" }] });
    } else if (used.has(o.id)) {
      nodes.push({ key: o.id, label: o.kind === "file" ? o.path : describeObj(o), kind: o.kind, ports: [{ id: o.id, label: o.kind === "file" ? (o.mode === "r" ? "read" : o.mode === "a" ? "append" : "write") : "" }] });
    }
  }
  const rank = (n: Node) => (n.kind === "tty" ? 0 : n.kind === "null" ? 1 : n.kind === "pipe" ? 2 : 3);
  return nodes.sort((a, b) => rank(a) - rank(b));
}

function procTitle(s: State, p: number): string {
  const proc = s.plan.procs[p];
  if (p === 0) return "shell";
  const step = s.step[p];
  const execd = step >= 0 && proc.calls[step].call === "exec";
  if (execd) {
    const c = proc.calls[step] as { argv: string[] };
    return `${proc.name}: ${c.argv.join(" ")}`;
  }
  return `${proc.name} (shell code)`;
}

export function svg(s: State, layout: Layout): string {
  const g = GEO[layout];
  const parts: string[] = [];
  const nodes = nodesFor(s);
  // process boxes
  const boxes: { y: number; h: number; rows: number[] }[] = [];
  let y = 6;
  s.plan.procs.forEach((_, p) => {
    const rows = visible(tableAt(s, p));
    const h = g.head + Math.max(rows.length, 1) * g.row + 6;
    boxes.push({ y, h, rows });
    y += h + 10;
  });
  const procH = y - 10;
  // resource nodes
  const nodeH = (n: Node) => (n.ports.length === 2 ? 48 : 30);
  const resH = nodes.reduce((a, n) => a + nodeH(n) + 12, -12);
  const H = Math.max(procH, resH) + 8;
  let ry = 6 + Math.max(0, (procH - resH) / 2);
  const portY = new Map<string, number>();
  for (const n of nodes) {
    const h = nodeH(n);
    parts.push(`<g class="sft-node sft-k-${n.kind}"><rect x="${g.resX}" y="${ry}" width="${g.resW}" height="${h}" rx="5"/>`);
    if (n.ports.length === 2) {
      parts.push(
        `<text class="sft-nlabel" x="${g.resX + g.resW - 8}" y="${ry + h / 2 + 4}" text-anchor="end">${esc(n.label)}</text>`,
        `<line class="sft-split" x1="${g.resX}" x2="${g.resX + g.resW * 0.55}" y1="${ry + h / 2}" y2="${ry + h / 2}"/>`,
      );
      n.ports.forEach((port, i) => {
        const py = ry + h / 4 + (i * h) / 2;
        portY.set(port.id, py);
        parts.push(`<text class="sft-port" x="${g.resX + 8}" y="${py + 4}">${port.label}</text>`);
      });
    } else {
      portY.set(n.ports[0].id, ry + h / 2);
      parts.push(`<text class="sft-nlabel" x="${g.resX + 8}" y="${ry + h / 2 + 4}">${esc(n.label)}${n.ports[0].label ? ` <tspan class="sft-port">${n.ports[0].label}</tspan>` : ""}</text>`);
    }
    parts.push(`</g>`);
    ry += h + 12;
  }
  // boxes, rows and arrows
  const arrows: string[] = [];
  s.plan.procs.forEach((_, p) => {
    const b = boxes[p];
    const t = tableAt(s, p);
    parts.push(
      `<g class="sft-proc${p === 0 ? " sft-shell" : ""}" data-proc="${p}"><rect class="sft-box" x="${g.boxX}" y="${b.y}" width="${g.boxW}" height="${b.h}" rx="6"/>`,
      `<text class="sft-ptitle" x="${g.boxX + 8}" y="${b.y + 16}">${esc(clip(procTitle(s, p), layout === "wide" ? 30 : 19))}</text>`,
    );
    if (!b.rows.length) parts.push(`<text class="sft-fd" x="${g.boxX + 10}" y="${b.y + g.head + 13}">no descriptors</text>`);
    b.rows.forEach((fd, i) => {
      const rowY = b.y + g.head + i * g.row;
      const cy = rowY + g.row / 2;
      const o = t.get(fd)!;
      parts.push(
        `<rect class="sft-cell" x="${g.boxX + 6}" y="${rowY + 1}" width="${g.boxW - 12}" height="${g.row - 3}" rx="3"/>`,
        `<text class="sft-fd" x="${g.boxX + 12}" y="${cy + 4}">${fd}${FD_NAME[fd] ? ` ${FD_NAME[fd]}` : ""}</text>`,
        `<circle class="sft-dot sft-k-${o.kind}" cx="${g.boxX + g.boxW - 6}" cy="${cy}" r="3"/>`,
      );
      const ty = portY.get(o.id);
      if (ty === undefined) return;
      const x1 = g.boxX + g.boxW - 6;
      const x2 = g.resX - 2;
      const mx = (x1 + x2) / 2;
      arrows.push(
        `<g class="sft-arrow sft-k-${o.kind}"><path d="M${x1} ${cy}C${mx} ${cy} ${mx} ${ty} ${x2 - 7} ${ty}"/><path class="sft-head" d="M${x2} ${ty}L${x2 - 8} ${ty - 4}L${x2 - 8} ${ty + 4}Z"/></g>`,
      );
    });
    parts.push(`</g>`);
  });
  const label = `Descriptor tables of ${s.plan.procs.length} processes for the command line ${s.text}, with arrows to the terminal, files and pipes they refer to.`;
  return `<svg class="sft-svg sft-${layout}" viewBox="0 0 ${g.W} ${H}" style="aspect-ratio:${g.W} / ${H}" role="img" aria-label="${esc(label)}">${parts.join("")}${arrows.join("")}</svg>`;
}

const clip = (t: string, n: number) => (t.length > n ? `${t.slice(0, n - 1)}…` : t);

// ---- The call lists.

export function lists(s: State): string {
  return s.plan.procs
    .map((proc, p) => {
      const step = s.step[p];
      const first = p === 0 ? "start" : "copy of the shell at fork";
      const items = [
        `<li><button type="button" name="step" data-proc="${p}" value="-1" aria-pressed="${step === -1}" disabled>${first}</button></li>`,
        ...proc.calls.map(
          (c, k) =>
            `<li><button type="button" name="step" data-proc="${p}" value="${k}" aria-pressed="${step === k}" class="sft-c-${c.call}" disabled>${esc(callText(c))}</button></li>`,
        ),
      ].join("");
      return `<section class="sft-calls" aria-label="System calls of ${esc(proc.name)}"><h4>${esc(p === 0 ? "shell" : `${proc.name}`)}</h4><ol>${items}</ol></section>`;
    })
    .join("");
}

export function summary(s: State): string {
  const parts = s.plan.procs.slice(1).map((proc, i) => {
    const t = s.plan.tables[i + 1][s.plan.tables[i + 1].length - 1];
    const exec = proc.calls[proc.calls.length - 1] as { argv: string[] };
    const fds = visible(t).map((fd) => `${FD_NAME[fd] ?? `descriptor ${fd}`} ${describeObj(t.get(fd)!)}`);
    return `${exec.argv[0]} starts with ${fds.join(", ")}`;
  });
  const bg = s.plan.procs[0].calls.some((c) => c.call === "wait") ? "" : " The shell does not wait, so it reads the next command while they run.";
  return `${parts.join("; ")}.${bg}`;
}

export function render(props: Props = {}): string {
  const text = typeof props.line === "string" && parse(props.line).ok ? props.line : DEFAULT_LINE;
  const mode: Mode = props.mode === "dash" ? "dash" : "paper";
  const s = makeState(text, mode);
  const examples = EXAMPLES.map((e) => `<button type="button" name="example" value="${esc(e)}" disabled>${esc(e)}</button>`).join("");
  return `<figure class="sft" data-mode="${mode}">
<div class="sft-top">
<label class="sft-line"><span>$</span><input type="text" name="line" value="${esc(text)}" spellcheck="false" autocomplete="off" autocapitalize="off" aria-label="Command line" disabled></label>
<label class="sft-mode">Planned as <select name="mode" disabled><option value="paper"${mode === "paper" ? " selected" : ""}>the paper's Shell</option><option value="dash"${mode === "dash" ? " selected" : ""}>dash 0.5.12, as recorded</option></select></label>
</div>
<div class="sft-examples">${examples}</div>
<p class="sft-error" data-part="error" aria-live="polite">${esc(s.error)}</p>
<div class="sft-plot" data-part="plot">${svg(s, "wide")}${svg(s, "narrow")}</div>
<div class="sft-lists" data-part="lists">${lists(s)}</div>
<p class="sft-summary" data-part="summary">${esc(summary(s))}</p>
<figcaption>Each box is a process's descriptor table after the call chosen in its list below; children are shown at the moment they execute the command. Calls are planned by a small shell written for the figure, not run. In the "dash" plan the calls match, one for one, what <code>strace -f</code> recorded for dash 0.5.12 on the example lines, with dash's descriptors 10 and up (its script and saved copies) left out. Operators: <code>&lt;</code>, <code>&gt;</code>, <code>&gt;&gt;</code>, <code>2&gt;&amp;1</code>, <code>|</code> and a final <code>&amp;</code>.</figcaption>
</figure>`;
}

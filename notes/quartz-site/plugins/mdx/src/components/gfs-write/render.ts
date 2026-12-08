// Markup for the GFS write stepper: the client, the master and the three
// replicas with the current step's messages, each replica's chunk drawn to
// scale with the region states computed from them, and the data-push times.
// The build renders the whole figure at step 0; client.ts redraws the same
// parts after every step.

import { instancePrefix } from "../../shared/dom";
import { esc } from "../../shared/format";
import {
  CHAIN,
  CHUNK_MIB,
  regions,
  SCENARIO_LABEL,
  SCENARIOS,
  scenarioKey,
  steps,
  type Msg,
  type MsgKind,
  type NodeId,
  type Region,
  type ReplicaId,
  type Scenario,
  type Seg,
  type Step,
} from "./model";

export interface Props {
  preset?: unknown;
}

export const W = 600;
export const W_NARROW = 380;
/** Redraw with the narrow coordinate system below this figure width, in px. */
export const NARROW_PX = 520;
export const H = 404;

interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

interface Geo {
  width: number;
  boxes: Record<NodeId, Box>;
  label: number;
}

function geo(width: number): Geo {
  const narrow = width < W;
  const top = { y: 8, h: 44 };
  const rep = { y: 104, h: 48 };
  const rw = narrow ? 104 : 170;
  const gap = narrow ? 25 : 25;
  const x0 = narrow ? 6 : 20;
  const tw = narrow ? 140 : 170;
  return {
    width,
    label: narrow ? 40 : 46,
    boxes: {
      C: { x: x0, w: tw, ...top },
      M: { x: width - x0 - tw, w: tw, ...top },
      A: { x: x0, w: rw, ...rep },
      P: { x: x0 + rw + gap, w: rw, ...rep },
      B: { x: x0 + 2 * (rw + gap), w: rw, ...rep },
    },
  };
}

const f1 = (v: number): string => v.toFixed(1);
const isRep = (n: NodeId): n is ReplicaId => n === "A" || n === "P" || n === "B";
const ms = (s: number): string => `${(s * 1000).toFixed(1)} ms`;

/** Endpoints of a message arrow, offset by direction so a request and its reply do not overlap. */
function ends(g: Geo, msg: Msg): [number, number, number, number] {
  const a = g.boxes[msg.from];
  const b = g.boxes[msg.to];
  const cx = (x: Box) => x.x + x.w / 2;
  if ((msg.from === "C" && msg.to === "M") || (msg.from === "M" && msg.to === "C")) {
    const c = g.boxes.C;
    const mm = g.boxes.M;
    const y = c.y + c.h / 2 + (msg.from === "C" ? -7 : 7);
    return msg.from === "C" ? [c.x + c.w, y, mm.x, y] : [mm.x, y, c.x + c.w, y];
  }
  if (isRep(msg.from) && isRep(msg.to)) {
    const lr = a.x < b.x;
    const y = a.y + a.h / 2 + (lr ? -8 : 8);
    return lr ? [a.x + a.w, y, b.x, y] : [a.x, y, b.x + b.w, y];
  }
  if (msg.from === "M") {
    const i = CHAIN.indexOf(msg.to as ReplicaId);
    return [a.x + a.w * (0.3 + 0.2 * i), a.y + a.h, cx(b), b.y];
  }
  // Client and a replica.
  if (msg.from === "C") return [a.x + a.w * 0.4, a.y + a.h, cx(b) - 9, b.y];
  return [cx(a) + 9, a.y, b.x + b.w * 0.6, b.y + b.h];
}

const KINDS: MsgKind[] = ["meta", "data", "ctrl", "err"];
export const KIND_LABEL: Record<MsgKind, string> = { meta: "metadata", data: "data", ctrl: "control", err: "error" };

function arrow(g: Geo, msg: Msg, uid: string): string {
  const [x1, y1, x2, y2] = ends(g, msg);
  const len = Math.hypot(x2 - x1, y2 - y1);
  const ex = x2 - ((x2 - x1) / len) * 2;
  const ey = y2 - ((y2 - y1) / len) * 2;
  return `<line class="gw-msg gw-k-${msg.kind}" x1="${f1(x1)}" y1="${f1(y1)}" x2="${f1(ex)}" y2="${f1(ey)}" marker-end="url(#${uid}-${msg.kind})"/>`;
}

const ROLE: Record<ReplicaId, string> = { A: "secondary", P: "primary", B: "secondary" };

function boxes(g: Geo, s: Step): string {
  const out: string[] = [];
  const box = (n: NodeId, cls: string, l1: string, l2: string) => {
    const b = g.boxes[n];
    out.push(
      `<g class="gw-node ${cls}"><rect x="${b.x}" y="${b.y}" width="${b.w}" height="${b.h}" rx="5"/>` +
        `<text class="gw-name" x="${b.x + 7}" y="${b.y + 18}">${esc(l1)}</text>` +
        `<text class="gw-sub" x="${b.x + 7}" y="${b.y + 35}">${esc(l2)}</text></g>`,
    );
  };
  box("C", "", "Client", s.cached ? "cached: primary P" : "nothing cached");
  box("M", "", "Master", `v${s.masterVersion} · lease: ${s.lease ?? "none"}`);
  for (const r of CHAIN) {
    const rep = s.replicas[r];
    const role = s.lease ? ROLE[r] : "replica";
    const sub = rep.error ? `v${rep.version} · error` : `v${rep.version}${rep.buffer.length ? ` · buffer ${rep.buffer.join(", ")}` : ""}`;
    box(r, `${rep.error ? "gw-error" : ""}${s.lease === r ? " gw-lease" : ""}`, `${r} · ${role}`, sub);
  }
  return out.join("");
}

/** Records r1 to r4 each get their own colour; later records reuse them in turn. */
const REC_CLASS = (rec: string | undefined): string => {
  const n = Number((rec ?? "r1").slice(1)) || 1;
  return `gw-r-${((n - 1) % 4) + 1}`;
};

const STRIP_Y = 184;
const ROW = 22;
const BAR = 15;

function strips(g: Geo, s: Step): string {
  const x0 = g.label;
  const x1 = g.width - 8;
  const x = (mib: number) => x0 + (mib / CHUNK_MIB) * (x1 - x0);
  const out: string[] = [];
  out.push(`<text class="gw-head" x="${x0}" y="${STRIP_Y - 10}">Chunk on each replica, and region state</text>`);
  const seg = (y: number, s0: number, s1: number, cls: string, text: string, title: string) => {
    const w = x(s1) - x(s0);
    out.push(
      `<g class="${cls}"><rect x="${f1(x(s0))}" y="${y}" width="${f1(Math.max(w, 1))}" height="${BAR}"><title>${esc(title)}</title></rect>` +
        (text && w > text.length * 6.5 + 4 ? `<text x="${f1(x(s0) + w / 2)}" y="${y + 11.5}" text-anchor="middle">${esc(text)}</text>` : "") +
        `</g>`,
    );
  };
  CHAIN.forEach((r, i) => {
    const y = STRIP_Y + i * ROW;
    out.push(`<text class="gw-rowlabel" x="${x0 - 6}" y="${y + 11.5}" text-anchor="end">${r}</text>`);
    out.push(`<rect class="gw-empty" x="${x0}" y="${y}" width="${f1(x1 - x0)}" height="${BAR}"/>`);
    for (const sg of s.replicas[r].segs as Seg[]) {
      const a = sg.start;
      const b = sg.start + sg.len;
      if (sg.kind === "rec") seg(y, a, b, `gw-seg ${REC_CLASS(sg.rec)}`, sg.rec ?? "", `${r}: ${sg.rec}, ${a} to ${b} MiB`);
      else if (sg.kind === "pad") seg(y, a, b, "gw-seg gw-pad", "pad", `${r}: padding, ${a} to ${b} MiB`);
      else seg(y, a, b, "gw-seg gw-junk", "?", `${r}: not the record, ${a} to ${b} MiB`);
    }
  });
  const ry = STRIP_Y + 3 * ROW + 6;
  out.push(`<text class="gw-rowlabel" x="${x0 - 6}" y="${ry + 11.5}" text-anchor="end">state</text>`);
  out.push(`<rect class="gw-empty" x="${x0}" y="${ry}" width="${f1(x1 - x0)}" height="${BAR}"/>`);
  for (const rg of regions(CHAIN.map((r) => s.replicas[r])) as Region[]) {
    const label = rg.state === "defined" ? "defined" : rg.state === "padding" ? "pad" : "inconsistent";
    const short = rg.state === "defined" ? `${rg.rec}` : rg.state === "padding" ? "pad" : "incons.";
    const w = x(rg.end) - x(rg.start);
    const text = w > label.length * 6.5 + 4 ? label : short;
    seg(ry, rg.start, rg.end, `gw-seg gw-st-${rg.state}`, text, `${rg.start} to ${rg.end} MiB: ${rg.state}${rg.rec ? ` (${rg.rec})` : ""}`);
  }
  const ay = ry + BAR + 13;
  for (let t = 0; t <= CHUNK_MIB; t += 16) {
    out.push(`<text class="gw-tick" x="${f1(x(t))}" y="${ay}" text-anchor="${t === 0 ? "start" : t === CHUNK_MIB ? "end" : "middle"}">${t}${t === CHUNK_MIB ? " MiB" : ""}</text>`);
  }
  return out.join("");
}

const PUSH_Y = 312;

function pushPanel(g: Geo, s: Step): string {
  const out: string[] = [];
  const x0 = 8;
  const x1 = g.width - 8;
  const p = s.push;
  out.push(
    `<text class="gw-head" x="${x0}" y="${PUSH_Y}">` +
      (p ? `Pushing ${esc(p.record)} (${p.bytes / (1 << 20)} MiB) to 3 replicas, 100 Mbps links` : "Data push to 3 replicas: not started") +
      `</text>`,
  );
  const max = p ? Math.max(p.chain, p.storeForward, p.star) : 1;
  const x = (t: number) => x0 + (t / max) * (x1 - x0);
  const rows: [string, number | null][] = [
    ["chain, forwarding 64 KiB pieces", p ? p.chain : null],
    ["chain, forwarding whole record", p ? p.storeForward : null],
    ["client sends to each replica", p ? p.star : null],
  ];
  rows.forEach(([label, t], i) => {
    const y = PUSH_Y + 10 + i * 27;
    const val = t === null ? "" : `: <tspan class="gw-val">${ms(t)}</tspan>`;
    out.push(`<text class="gw-sub" x="${x0}" y="${y + 9}">${esc(label)}${val}</text>`);
    out.push(
      t === null
        ? `<rect class="gw-empty" x="${x0}" y="${y + 13}" width="${f1(x1 - x0)}" height="7" rx="2"/>`
        : `<rect class="gw-pbar" x="${x0}" y="${y + 13}" width="${f1(x(t) - x0)}" height="7" rx="2"/>`,
    );
  });
  return out.join("");
}

export function svg(s: Step, width: number, uid: string, scenario: Scenario): string {
  const g = geo(width);
  const defs =
    `<defs>` +
    KINDS.map(
      (k) => `<marker id="${uid}-${k}" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="5" markerHeight="5" orient="auto"><path d="M0 0L8 4L0 8Z" class="gw-head-${k}"/></marker>`,
    ).join("") +
    `</defs>`;
  const regs = regions(CHAIN.map((r) => s.replicas[r]))
    .map((r) => `${r.start} to ${r.end} MiB ${r.state}${r.rec ? ` (${r.rec})` : ""}`)
    .join("; ");
  const msgs = s.msgs.map((m) => `${m.from} to ${m.to} (${KIND_LABEL[m.kind]})`).join(", ");
  const label = `Simulated GFS record append, scenario ${SCENARIO_LABEL[scenario]}, ${s.title}. ${msgs ? `Messages: ${msgs}. ` : ""}Regions: ${regs}.`;
  return (
    `<svg class="gw-svg" viewBox="0 0 ${width} ${H}" role="img" aria-label="${esc(label)}">${defs}` +
    boxes(g, s) +
    s.msgs.map((m) => arrow(g, m, uid)).join("") +
    strips(g, s) +
    pushPanel(g, s) +
    `</svg>`
  );
}

export function scenarioButtons(sc: Scenario): string {
  return SCENARIOS.map((k) => `<button type="button" name="scenario" value="${k}" aria-pressed="${k === sc}" disabled>${esc(SCENARIO_LABEL[k])}</button>`).join("");
}

export function counter(i: number, n: number): string {
  return `step ${i} of ${n - 1}`;
}

export const legend = (): string =>
  [
    ["gw-key-meta", "metadata"],
    ["gw-key-data", "data"],
    ["gw-key-ctrl", "control"],
    ["gw-key-err", "error"],
    ["gw-key-defined", "defined"],
    ["gw-key-inconsistent", "inconsistent or not the record (?)"],
    ["gw-key-padding", "padding"],
  ]
    .map(([c, t]) => `<li><span class="gw-key ${c}"></span><span>${esc(t)}</span></li>`)
    .join("") +
  `<li><span class="gw-keys">${[1, 2, 3, 4].map((n) => `<span class="gw-key gw-key-r${n}"></span>`).join("")}</span><span>records r1 to r4</span></li>`;

/** The step text as HTML. */
export const stepHtml = (s: Step): string => `<b>${esc(s.title)}.</b> ${esc(s.text)}`;

/**
 * Hidden copies of the three longest step texts across all scenarios. They share
 * a grid cell with the live text, so the box keeps the height of the longest step
 * at whatever width the figure has.
 */
export function ghosts(): string {
  const all = SCENARIOS.flatMap((k) => steps(k).map(stepHtml));
  const top = [...new Set(all)].sort((a, b) => b.length - a.length).slice(0, 3);
  return top.map((h) => `<div class="gw-ghost" aria-hidden="true">${h}</div>`).join("");
}

export const CAPTION =
  "Simulation of one record append, computed in the browser; not a trace. Region states come from comparing the three replicas byte range by byte range. " +
  "Data-push times come from a piece-by-piece model of full-duplex 100 Mbps links with 0.1 ms per hop; the 64 KiB forwarding unit is an assumption (GFS does not state one). Sizes are in MiB.";

export function render(props: Props): string {
  const sc = scenarioKey(props.preset);
  const all = steps(sc);
  const s = all[0];
  const uid = instancePrefix("gw");
  return (
    `<figure class="gw" data-preset="${sc}" data-uid="${uid}">` +
    `<div class="gw-scen" role="group" aria-label="Scenario">${scenarioButtons(sc)}</div>` +
    `<div class="gw-bar"><button type="button" name="back" disabled>Back</button><button type="button" name="next" class="gw-primary" disabled>Next</button><button type="button" name="reset" disabled>Reset</button>` +
    `<span class="gw-count" data-part="count">${counter(0, all.length)}</span></div>` +
    `<div class="gw-step">${ghosts()}<div data-part="step" aria-live="polite">${stepHtml(s)}</div></div>` +
    `<div class="gw-plot" data-part="plot">${svg(s, W, uid, sc)}</div>` +
    `<ul class="gw-legend">${legend()}</ul>` +
    `<figcaption>${esc(CAPTION)}</figcaption></figure>`
  );
}

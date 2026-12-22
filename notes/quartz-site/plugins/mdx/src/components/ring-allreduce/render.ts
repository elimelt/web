// Markup for the AllReduce bandwidth figure: N workers on a ring, each with
// its own NIC bandwidth, which the reader drags; beside them, the time of a
// ring AllReduce and of a parameter-server AllReduce (W0 as the server) on
// those NICs, each bar split into the algorithm's steps. The build renders
// the equal-bandwidth case with the controls disabled; the client redraws the
// same parts from these functions.

import { esc } from "../../shared/format";
import { BW_MIN, clampBw, LABELS, measured, nKey, RATE, SECONDS_PER_UNIT, timed, WORKERS, type Algo, type Timed } from "./model";

export interface Props {
  n?: unknown;
}

export interface State {
  n: number;
  /** Each worker's NIC bandwidth as a fraction of B. */
  bw: number[];
}

export const initialState = (props: Props = {}): State => {
  const n = nKey(props.n);
  return { n, bw: new Array<number>(n).fill(1) };
};

/** Adds or removes the last worker; a new worker gets the full bandwidth. */
export function resize(s: State, n: number): State {
  const k = nKey(n) === n ? n : s.n;
  return { n: k, bw: Array.from({ length: k }, (_, w) => s.bw[w] ?? 1) };
}

export const VIEW = 280;
const CX = 140;
const CY = 136;
const RING = 92;
const NODE = 25;

export const nodeXY = (n: number, w: number): [number, number] => {
  const a = -Math.PI / 2 + (2 * Math.PI * w) / n;
  return [CX + RING * Math.cos(a), CY + RING * Math.sin(a)];
};

const f1 = (v: number): string => v.toFixed(1);
const mbps = (bw: number): string => {
  const v = (bw * RATE) / 1e6;
  return Number.isInteger(v) ? String(v) : v.toFixed(1).replace(/\.0$/, "");
};
const secs = (units: number): string => (units * SECONDS_PER_UNIT).toFixed(2);

/** The ring and its NICs. Ring links are drawn as wide as their rate, min(bw of the two ends). */
export function diagram(s: State, interactive = false): string {
  const { n, bw } = s;
  const slowest = Math.min(...bw);
  const out: string[] = [
    `<svg viewBox="0 0 ${VIEW} ${VIEW}" class="ar-svg" role="group" aria-label="${esc(`${n} workers in a ring; W0 is also the parameter server`)}">`,
  ];
  // Parameter-server links: W0 to every other worker.
  const [x0, y0] = nodeXY(n, 0);
  for (let w = 1; w < n; w++) {
    const [x, y] = nodeXY(n, w);
    out.push(`<line class="ar-spoke" x1="${f1(x0)}" y1="${f1(y0)}" x2="${f1(x)}" y2="${f1(y)}"/>`);
  }
  // Ring links, as arcs from w to w + 1 between the node circles.
  for (let w = 0; w < n; w++) {
    const v = (w + 1) % n;
    const rate = Math.min(bw[w], bw[v]);
    const gapA = (NODE + 4) / RING;
    const a0 = -Math.PI / 2 + (2 * Math.PI * w) / n + gapA;
    const a1 = -Math.PI / 2 + (2 * Math.PI * (w + 1)) / n - gapA;
    const p = (a: number) => `${f1(CX + RING * Math.cos(a))} ${f1(CY + RING * Math.sin(a))}`;
    const large = a1 - a0 > Math.PI ? 1 : 0;
    const cls = `ar-link${rate <= slowest + 1e-9 && slowest < 1 ? " ar-link-slow" : ""}`;
    out.push(
      `<path class="${cls}" d="M${p(a0)} A${RING} ${RING} 0 ${large} 1 ${p(a1)}" style="stroke-width:${f1(1 + 5 * rate)}"><title>${esc(
        `W${w} to W${v}: ${mbps(rate)} MB/s`,
      )}</title></path>`,
    );
    // Arrowhead at the receiving end, along the tangent.
    const ex = CX + RING * Math.cos(a1);
    const ey = CY + RING * Math.sin(a1);
    const tx = -Math.sin(a1);
    const ty = Math.cos(a1);
    const h = 7;
    const q = (dx: number, dy: number) => `${f1(ex + dx)} ${f1(ey + dy)}`;
    out.push(`<path class="${cls} ar-head" d="M${q(-tx * h - ty * h * 0.6, -ty * h + tx * h * 0.6)} L${q(0, 0)} L${q(-tx * h + ty * h * 0.6, -ty * h - tx * h * 0.6)}"/>`);
  }
  // Nodes: a NIC gauge (the arc's length is the bandwidth) around the worker's name and rate.
  const C = 2 * Math.PI * (NODE + 3.5);
  for (let w = 0; w < n; w++) {
    const [x, y] = nodeXY(n, w);
    const pct = Math.round(bw[w] * 100);
    const attrs = interactive ? `tabindex="0"` : `aria-disabled="true"`;
    out.push(
      `<g class="ar-node${bw[w] <= slowest + 1e-9 && slowest < 1 ? " ar-node-slow" : ""}" data-worker="${w}" role="slider" ${attrs} aria-label="${esc(
        `W${w}'s NIC bandwidth${w === 0 ? " (W0 is the parameter server)" : ""}`,
      )}" aria-valuemin="${Math.round(BW_MIN * 100)}" aria-valuemax="100" aria-valuenow="${pct}" aria-valuetext="${esc(`${mbps(bw[w])} MB/s`)}">` +
        `<circle class="ar-disc" cx="${f1(x)}" cy="${f1(y)}" r="${NODE}"/>` +
        `<circle class="ar-gtrack" cx="${f1(x)}" cy="${f1(y)}" r="${NODE + 3.5}"/>` +
        `<circle class="ar-gauge" cx="${f1(x)}" cy="${f1(y)}" r="${NODE + 3.5}" transform="rotate(-90 ${f1(x)} ${f1(y)})" stroke-dasharray="${f1(C * bw[w])} ${f1(C)}"/>` +
        `<text class="ar-name" x="${f1(x)}" y="${f1(y - 3)}" text-anchor="middle">W${w}</text>` +
        `<text class="ar-rate" x="${f1(x)}" y="${f1(y + 10)}" text-anchor="middle">${mbps(bw[w])}</text>` +
        `</g>`,
    );
  }
  out.push(`</svg>`);
  return out.join("");
}

const PHASE_NAMES: Record<string, string> = {
  "reduce-scatter": "ReduceScatter",
  "all-gather": "AllGather",
  reduce: "reduce",
  broadcast: "broadcast",
};

/** A tick step that gives at most six ticks up to `max` seconds. */
function tickStep(max: number): number {
  for (const k of [0.1, 0.2, 0.25, 0.5, 1, 2, 2.5, 5, 10, 20, 25, 50]) if (max / k <= 6) return k;
  return 100;
}

/** Both algorithms' times on the current NICs, as bars of steps on one seconds axis. */
export function bars(s: State): string {
  const { n, bw } = s;
  const equal = bw.every((b) => b === 1);
  const runs: [Algo, Timed][] = [
    ["ring", timed("ring", n, bw)],
    ["ps", timed("ps", n, bw)],
  ];
  const meas = (a: Algo) => (equal ? measured(a, n) : undefined);
  const top = Math.max(...runs.map(([a, t]) => Math.max(t.total * SECONDS_PER_UNIT, meas(a)?.median ?? 0)));
  const step = tickStep(top);
  const axisMax = Math.ceil((top * 1.02) / step) * step;
  const pct = (sec: number) => `${((sec / axisMax) * 100).toFixed(2)}%`;
  const out: string[] = [];
  for (const [algo, t] of runs) {
    let at = 0;
    const segs = t.steps.map((st, i) => {
      const sec = st.time * SECONDS_PER_UNIT;
      const title = `Step ${i + 1} of ${t.steps.length}, ${PHASE_NAMES[st.phase]}: ${sec.toFixed(3)} s, set by W${st.bound}'s NIC`;
      const seg = `<span class="ar-seg" style="left:${pct(at)};width:${pct(sec)}" title="${esc(title)}"></span>`;
      at += sec;
      return seg;
    });
    const m = meas(algo);
    const mark = m
      ? `<span class="ar-mark" style="left:${pct(m.median)}" title="${esc(`Measured median of ${m.runs} runs: ${m.median.toFixed(2)} s`)}"></span>`
      : "";
    const nic =
      algo === "ring"
        ? `${t.steps.length} steps; every NIC sends and receives ${fracM(t.sent[0], n)} M`
        : `${t.steps.length} steps; W0's NIC sends and receives ${fracM(t.sent[0], n)} M, ${n === 2 ? "W1's" : "every other NIC"} ${fracM(t.sent[1], n)} M`;
    out.push(
      `<div class="ar-bar ar-bar-${algo}"><div class="ar-bhead"><strong>${LABELS[algo]}</strong><span class="ar-time">${secs(t.total)} s${
        m ? ` <span class="ar-meas">(measured ${m.median.toFixed(2)} s)</span>` : ""
      }</span></div><div class="ar-track">${segs.join("")}${mark}</div><p class="ar-nic">${nic}</p></div>`,
    );
  }
  const ticks: string[] = [];
  for (let v = 0; v <= axisMax + 1e-9; v += step) ticks.push(`<span style="left:${pct(v)}">${Number(v.toFixed(2))}</span>`);
  out.push(`<div class="ar-axis">${ticks.join("")}</div><p class="ar-axislabel">seconds for a 64 MiB buffer</p>`);
  const [ring, ps] = runs.map(([, t]) => t.total);
  out.push(`<p class="ar-ratio">Parameter server ÷ ring: <b>${(ps / ring).toFixed(2)}</b></p>`);
  return out.join("");
}

/** k chunks of M/N as a multiple of M: 1.5, 0.67, 3. */
function fracM(k: number, n: number): string {
  return String(Math.round((k / n) * 100) / 100);
}

export function render(props: Props = {}): string {
  const s = initialState(props);
  return `<figure class="rar" data-n="${s.n}">
<div class="ar-body">
<div class="ar-left">
<div class="ar-ring" data-part="ring">${diagram(s)}</div>
<p class="ar-key" aria-hidden="true">Each worker shows its NIC rate in MB/s. <span class="ar-key-ring"></span>ring link <span class="ar-key-ps"></span>link to the parameter server, W0</p>
<div class="ar-tools"><span class="ar-count" role="group" aria-label="Workers"><button type="button" name="fewer" aria-label="Remove a worker" disabled>−</button><span data-part="count">${s.n} workers</span><button type="button" name="more" aria-label="Add a worker" disabled>+</button></span><button type="button" name="equal" disabled>Equal NICs</button></div>
</div>
<div class="ar-right" data-part="bars" aria-live="polite">${bars(s)}</div>
</div>
<figcaption>Bandwidth model of the two algorithms with one NIC rate per worker, B = ${RATE / 1e6} MB/s at full rate and a 64 MiB buffer; latency is left out. Drag a worker up or down, or focus it and use the arrow keys, to change its NIC's rate in both directions. Each bar is divided into the algorithm's steps, and a step lasts as long as the busiest NIC it uses needs. With equal NICs, the tick on each bar marks the median of the measured runs.</figcaption>
</figure>`;
}

export { clampBw, WORKERS };

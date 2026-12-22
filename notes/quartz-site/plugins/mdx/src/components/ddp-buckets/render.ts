// Markup for the DDP bucket cutter. The build renders the figure cut as DDP
// cuts it by default; the client redraws the same parts from these functions
// whenever the reader adds or removes a seam. Two geometries are drawn, one
// for the page column and one for a phone, and CSS shows one of them, so the
// SVG text keeps a readable size at both widths.

import { esc, num } from "../../shared/format";
import {
  ALPHA_MS,
  BETA_BPMS,
  buckets,
  ddpCut,
  KEYS,
  LABELS,
  matchRecorded,
  MEASURED,
  MiB,
  N,
  NAMES,
  READY,
  REPLAY,
  rows,
  simulate,
  SIZES,
  type Cut,
  type Key,
  type Result,
} from "./model";

export interface Geo {
  W: number;
  label: number;
  right: number;
  rowH: number;
  gap: number;
  small: number;
  font: number;
}

export const GEOS: Record<"wide" | "narrow", Geo> = {
  wide: { W: 640, label: 70, right: 8, rowH: 17, gap: 6, small: 16, font: 11 },
  narrow: { W: 380, label: 54, right: 6, rowH: 19, gap: 6, small: 14, font: 11.5 },
};

const SMALL = 64 * 1024;
const BLOCK_MATRIX = 4 * MiB;
const T_MAX = 350;

/** x extent of each tensor in the wrapped ribbon, and each row's y. */
export function layout(g: Geo) {
  const rs = rows();
  const data = g.W - g.label - g.right;
  // A block row holds four small tensors and two 4 MiB matrices.
  const matrixW = (data - 4 * g.small) / 2;
  const x0: number[] = new Array(N);
  const x1: number[] = new Array(N);
  const rowOf: number[] = new Array(N);
  rs.forEach((r, ri) => {
    let x = g.label;
    for (let i = r.start; i < r.end; i++) {
      const w = SIZES[i] < SMALL ? g.small : (SIZES[i] / BLOCK_MATRIX) * matrixW;
      x0[i] = x;
      x1[i] = x + w;
      rowOf[i] = ri;
      x += w;
    }
  });
  const top = 4;
  const yOf = (ri: number) => top + ri * (g.rowH + g.gap);
  const height = yOf(rs.length) + 2;
  return { rs, x0, x1, rowOf, yOf, height };
}

const shortName = (name: string) =>
  name
    .replace(/^blocks\.\d+\./, "")
    .replace(".weight", ".w")
    .replace(".bias", ".b");

const fmtBytes = (b: number) => (b >= MiB ? `${num(b / MiB, 2)} MiB` : `${num(b / 1024, 0)} KiB`);

export function ribbon(cut: Cut, g: Geo): string {
  const L = layout(g);
  const bs = buckets(cut);
  const bucketOf: number[] = new Array(N);
  bs.forEach(([s, e], k) => {
    for (let i = s; i < e; i++) bucketOf[i] = k;
  });
  const parts: string[] = [];
  L.rs.forEach((r, ri) => {
    const y = L.yOf(ri);
    parts.push(`<text class="ddpb-rowlabel" x="${g.label - 6}" y="${y + g.rowH / 2 + 4}" text-anchor="end">${r.label}</text>`);
  });
  for (let i = 0; i < N; i++) {
    const y = L.yOf(L.rowOf[i]);
    const w = L.x1[i] - L.x0[i];
    const k = bucketOf[i];
    parts.push(
      `<rect class="ddpb-t ddpb-c${k % 2}" x="${L.x0[i] + 0.5}" y="${y}" width="${Math.max(0, w - 1)}" height="${g.rowH}"><title>${esc(`${NAMES[i]}, ${fmtBytes(SIZES[i])}, gradient ready at ${num(READY[i], 1)} ms; bucket ${k}`)}</title></rect>`,
    );
    if (w > 40) {
      parts.push(`<text class="ddpb-tname" x="${L.x0[i] + w / 2}" y="${y + g.rowH / 2 + 4}" text-anchor="middle">${shortName(NAMES[i])}</text>`);
    }
  }
  // Seams: seam i lies after position i. A seam at the end of a row is drawn there.
  for (let i = 0; i < N - 1; i++) {
    const x = L.x1[i];
    const y = L.yOf(L.rowOf[i]);
    const on = cut[i];
    const label = `Seam between ${NAMES[i]} and ${NAMES[i + 1]}: ${on ? "bucket boundary" : "no boundary"}`;
    parts.push(
      `<g class="ddpb-seam${on ? " ddpb-on" : ""}" data-seam="${i}" tabindex="0" role="switch" aria-checked="${on}" aria-label="${esc(label)}">`,
      `<rect class="ddpb-hit" x="${x - 6}" y="${y - 3}" width="12" height="${g.rowH + 6}"/>`,
      on
        ? `<line class="ddpb-mark" x1="${x}" x2="${x}" y1="${y - 3}" y2="${y + g.rowH + 3}"/>`
        : `<line class="ddpb-mark" x1="${x}" x2="${x}" y1="${y + g.rowH - 5}" y2="${y + g.rowH + 2}"/>`,
      `</g>`,
    );
  }
  const n = bs.length;
  return `<svg class="ddpb-ribbon" viewBox="0 0 ${g.W} ${L.height}" role="group" aria-label="The model's 76 gradient tensors in the order their gradients become ready, cut into ${n} bucket${n === 1 ? "" : "s"}. Each seam between two tensors is a switch.">${parts.join("")}</svg>`;
}

export function timeline(cut: Cut, g: Geo, r: Result = simulate(cut)): string {
  const left = g.label;
  const right = g.W - g.right;
  const xOf = (t: number) => left + (Math.min(t, T_MAX) / T_MAX) * (right - left);
  const lane = { grad: 6, model: 34, rec: 62 };
  const lh = 16;
  const recLaneH = 2 * lh + 4;
  const H = lane.rec + recLaneH + 28;
  const parts: string[] = [];
  for (let t = 0; t <= T_MAX; t += 50) {
    const x = xOf(t);
    parts.push(
      `<line class="ddpb-grid" x1="${x}" x2="${x}" y1="2" y2="${H - 22}"/>`,
      `<text class="ddpb-tick" x="${x}" y="${H - 8}" text-anchor="middle">${t}</text>`,
    );
  }
  parts.push(`<text class="ddpb-tick" x="${left - 6}" y="${H - 8}" text-anchor="end">ms</text>`);

  const bucketOf: number[] = new Array(N);
  r.buckets.forEach((b) => {
    for (let i = b.start; i < b.end; i++) bucketOf[i] = b.index;
  });
  // Exposed span: from the last gradient to the last AllReduce's completion.
  parts.push(
    `<rect class="ddpb-exposed" x="${xOf(r.lastReady)}" y="${lane.grad - 3}" width="${Math.max(0, xOf(r.finish) - xOf(r.lastReady))}" height="${lane.model + lh + 3 - lane.grad + 3}"/>`,
  );
  parts.push(`<text class="ddpb-lane" x="${left - 6}" y="${lane.grad + lh / 2 + 4}" text-anchor="end">gradients</text>`);
  const order = READY.map((t, i) => [t, i] as const).sort((a, b) => a[0] - b[0]);
  let prev = 0;
  for (const [t, i] of order) {
    parts.push(`<rect class="ddpb-c${bucketOf[i] % 2}" x="${xOf(prev)}" y="${lane.grad}" width="${Math.max(0.3, xOf(t) - xOf(prev))}" height="${lh}"/>`);
    prev = t;
  }
  parts.push(`<text class="ddpb-lane" x="${left - 6}" y="${lane.model + lh / 2 + 4}" text-anchor="end">AllReduce</text>`);
  for (const b of r.buckets) {
    if (b.begin > b.launch + 0.05) {
      parts.push(`<rect class="ddpb-queued" x="${xOf(b.launch)}" y="${lane.model + 4}" width="${xOf(b.begin) - xOf(b.launch)}" height="${lh - 8}"/>`);
    }
    parts.push(
      `<rect class="ddpb-c${b.index % 2} ddpb-ar" x="${xOf(b.begin)}" y="${lane.model}" width="${Math.max(0.6, xOf(b.finish) - xOf(b.begin))}" height="${lh}"><title>${esc(`bucket ${b.index}: ${fmtBytes(b.bytes)}, launched ${num(b.launch, 1)} ms, reduced ${num(b.begin, 1)} to ${num(b.finish, 1)} ms`)}</title></rect>`,
    );
  }
  const ex = r.exposed;
  const exX = Math.min(xOf(r.finish) + 4, right - 4);
  const anchor = xOf(r.finish) + 90 > right ? "end" : "start";
  parts.push(
    `<text class="ddpb-exlabel" x="${anchor === "end" ? xOf(r.lastReady) - 4 : exX}" y="${lane.grad + lh / 2 + 4}" text-anchor="${anchor}">exposed ${num(ex, 1)} ms</text>`,
  );

  // The recorded step with this layout, when one exists.
  const key = matchRecorded(cut);
  parts.push(`<text class="ddpb-lane" x="${left - 6}" y="${lane.rec + lh / 2 + 4}" text-anchor="end">recorded</text>`);
  if (key) {
    const rec = REPLAY.configs[key];
    const lastReady = Math.max(...rec.ready);
    const ends: number[] = [];
    parts.push(
      `<rect class="ddpb-exposed ddpb-recex" x="${xOf(lastReady)}" y="${lane.rec - 3}" width="${Math.max(0, xOf(rec.bwd_end) - xOf(lastReady))}" height="${recLaneH + 4}"/>`,
    );
    rec.buckets.forEach((b, k) => {
      let row = ends.findIndex((e) => e <= b.launch + 1e-9);
      if (row < 0 || row > 1) row = ends.length < 2 ? ends.length : ends[0] <= ends[1] ? 0 : 1;
      ends[row] = b.finish;
      parts.push(
        `<rect class="ddpb-c${k % 2} ddpb-rec" x="${xOf(b.launch)}" y="${lane.rec + row * (lh + 4)}" width="${Math.max(0.6, xOf(b.finish) - xOf(b.launch))}" height="${lh}"/>`,
      );
    });
    parts.push(
      `<line class="ddpb-recmark" x1="${xOf(lastReady)}" x2="${xOf(lastReady)}" y1="${lane.rec - 3}" y2="${lane.rec + recLaneH + 1}"/>`,
    );
  } else {
    parts.push(
      `<text class="ddpb-none" x="${left + 4}" y="${lane.rec + lh / 2 + 4}">No recorded step used this layout.</text>`,
    );
  }
  return `<svg class="ddpb-time" viewBox="0 0 ${g.W} ${H}" role="img" aria-label="${esc(timeAria(cut, r, key))}">${parts.join("")}</svg>`;
}

function timeAria(cut: Cut, r: Result, key: Key | null): string {
  const base = `Model: ${r.launches} AllReduces, the first launched at ${num(r.firstLaunch, 1)} ms; the last gradient is ready at ${num(r.lastReady, 1)} ms and communication ends ${num(r.exposed, 1)} ms later.`;
  return key ? `${base} The recorded step with this layout is drawn below the model.` : base;
}

export function readout(cut: Cut, r: Result = simulate(cut)): string {
  const key = matchRecorded(cut);
  const last = r.buckets[r.buckets.length - 1];
  const model = `<p class="ddpb-line"><strong>${r.launches} bucket${r.launches === 1 ? "" : "s"}</strong>, first launched at ${num(r.firstLaunch, 1)} ms. Exposed after the last gradient: <strong>${num(r.exposed, 1)} ms</strong>, of which the last bucket (${fmtBytes(last.bytes)}) needs at least α + b/β = ${num(r.floor, 1)} ms.</p>`;
  const rec = key
    ? `<p class="ddpb-line ddpb-recline">DDP builds this layout for <code>bucket_cap_mb=${key.startsWith("default") ? "None" : key}</code>${key === "default-last" ? " with <code>DDP_SET_LAST_BUCKET_CAP=1</code>" : ""}. Measured on the 4-vCPU VM: exposed ${num(MEASURED[key].exposed.mean, 1)} ms (${num(MEASURED[key].exposed.min, 1)} to ${num(MEASURED[key].exposed.max, 1)}), first launch ${num(MEASURED[key].first_launch.mean, 1)} ms.</p>`
    : `<p class="ddpb-line ddpb-recline">No measured configuration produces this layout.</p>`;
  return model + rec;
}

export function presets(cut: Cut, disabled: boolean): string {
  const shown: Key[] = ["default", "default-last", "1", "5", "25", "100"];
  const btn = (k: Key) => {
    const on = ddpCut(k).every((v, i) => v === cut[i]);
    return `<button type="button" name="preset" value="${k}" aria-pressed="${on}"${disabled ? " disabled" : ""}>${LABELS[k]}</button>`;
  };
  return [
    `<span class="ddpb-plabel">Cut as DDP does for <code>bucket_cap_mb</code></span>`,
    shown.map(btn).join(""),
    `<button type="button" name="clear"${disabled ? " disabled" : ""}>Remove all seams</button>`,
  ].join("");
}

export function initialCut(preset: string | undefined): Cut {
  const key = (KEYS as readonly string[]).includes(preset ?? "") ? (preset as Key) : "default";
  return ddpCut(key);
}

export interface Props {
  preset?: string;
}

export function body(cut: Cut, disabled: boolean): string {
  const r = simulate(cut);
  return [
    `<div class="ddpb-presets" data-part="presets">${presets(cut, disabled)}</div>`,
    `<div class="ddpb-wide" data-part="wide">${ribbon(cut, GEOS.wide)}${timeline(cut, GEOS.wide, r)}</div>`,
    `<div class="ddpb-narrow" data-part="narrow">${ribbon(cut, GEOS.narrow)}${timeline(cut, GEOS.narrow, r)}</div>`,
    `<div class="ddpb-readout" data-part="readout" aria-live="polite">${readout(cut, r)}</div>`,
  ].join("");
}

export function render(props: Props): string {
  const cut = initialCut(props.preset);
  return [
    `<figure class="ddpb" data-preset="${esc(props.preset ?? "default")}">`,
    `<div data-part="body">${body(cut, true)}</div>`,
    `<figcaption>Click a seam between two tensors to add or remove a bucket boundary (or tab to it and press Enter). Tensors are in the order their gradients became ready in the recorded backward pass of the 25.5 M-parameter MLP stack; widths are bytes, with tensors under 64 KiB drawn wider than their size. The model lanes are a simulation: gradients become ready as in the recorded 100 MiB step, where no communication overlaps the backward pass, and AllReduces run one at a time in bucket order, each taking α + b/β with α = ${num(ALPHA_MS, 2)} ms and β = ${num(BETA_BPMS / 1e6, 2)} GB/s from the isolated gloo sweep. The recorded lane is the measured step with the same layout, where four ranks share four vCPUs.</figcaption>`,
    `</figure>`,
  ].join("");
}

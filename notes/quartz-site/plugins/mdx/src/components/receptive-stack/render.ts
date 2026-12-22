// Markup for the receptive-field stack. The build renders the default stack
// with the centre output unit picked, so the page shows the finished figure
// before any script runs; the client redraws the same parts from these
// functions whenever the reader edits a row or picks another unit.

import { esc } from "../../shared/format";
import { DILATIONS, field, INPUT, KERNELS, MAX_LAYERS, outputSize, parseStack, rows, STRIDES, type Layer } from "./model";

export interface State {
  stack: Layer[];
  /** The picked output unit, as column and row of the last layer's output. */
  ux: number;
  uy: number;
}

export function initialState(stackProp?: string): State {
  const stack = parseStack(stackProp);
  const n = outputSize(stack);
  return { stack, ux: Math.floor((n - 1) / 2), uy: Math.floor((n - 1) / 2) };
}

/** Keeps the picked unit inside the output after an edit changed its size. */
export function clampUnit(state: State): State {
  const n = outputSize(state.stack);
  const c = (v: number) => Math.max(0, Math.min(n - 1, v));
  return { ...state, ux: c(state.ux), uy: c(state.uy) };
}

// ---- The layer table.

const options = (values: number[], current: number) =>
  values.map((v) => `<option value="${v}"${v === current ? " selected" : ""}>${v}</option>`).join("");

function select(name: string, label: string, values: number[], current: number, off: boolean): string {
  return `<select name="${name}" aria-label="${esc(label)}"${off ? " disabled" : ""}>${options(values, current)}</select>`;
}

export function table(state: State, disabled: boolean): string {
  const rs = rows(state.stack);
  const dis = disabled ? " disabled" : "";
  const body = state.stack
    .map((l, i) => {
      const n = i + 1;
      const kind = `<select name="kind-${i}" aria-label="Layer ${n} type"${dis}><option value="conv"${l.kind === "conv" ? " selected" : ""}>conv</option><option value="pool"${l.kind === "pool" ? " selected" : ""}>pool</option></select>`;
      const dil = l.kind === "pool" ? `<span class="receptive-stack-na" title="pooling has no dilation">1</span>` : select(`d-${i}`, `Layer ${n} dilation`, DILATIONS, l.d, disabled);
      const r = rs[i];
      return `<tr${r.n === 0 ? ' class="receptive-stack-empty"' : ""}><th scope="row">${n}</th><td>${kind}</td><td>${select(`k-${i}`, `Layer ${n} kernel`, KERNELS, l.k, disabled)}</td><td>${select(`s-${i}`, `Layer ${n} stride`, STRIDES, l.s, disabled)}</td><td>${dil}</td><td class="receptive-stack-num">${r.r}</td><td class="receptive-stack-num">${r.j}</td><td class="receptive-stack-num">${r.n}</td><td><button type="button" name="remove-${i}" aria-label="Remove layer ${n}"${dis}>×</button></td></tr>`;
    })
    .join("");
  return [
    `<table class="receptive-stack-table"><thead><tr><th scope="col">#</th><th scope="col">layer</th><th scope="col"><abbr title="kernel size">k</abbr></th><th scope="col"><abbr title="stride">s</abbr></th><th scope="col"><abbr title="dilation">d</abbr></th><th scope="col"><abbr title="receptive field, pixels">r</abbr></th><th scope="col"><abbr title="jump between units, pixels">j</abbr></th><th scope="col"><abbr title="output size">n</abbr></th><th scope="col"><span class="receptive-stack-sr">remove</span></th></tr></thead>`,
    `<tbody><tr class="receptive-stack-input"><th scope="row">0</th><td colspan="4">input</td><td class="receptive-stack-num">1</td><td class="receptive-stack-num">1</td><td class="receptive-stack-num">${INPUT}</td><td></td></tr>${body}</tbody></table>`,
  ].join("");
}

export function addButton(state: State, disabled: boolean): string {
  const off = disabled || state.stack.length >= MAX_LAYERS;
  return `<button type="button" name="add"${off ? " disabled" : ""}>Add a layer</button>`;
}

// ---- The input heatmap and the output map.

export const W = 400;
export const H = 268;
const IX = 6;
const IY = 22;
const CELL = 6;
const OX = 268;
const OW = 126;

/** Geometry of the output map: cell size and origin. */
export function outGeom(n: number) {
  const cell = n > 0 ? Math.min(14, OW / n) : OW;
  return { cell, x: OX + (OW - cell * n) / 2, y: IY };
}

/** The output unit whose window is centred nearest input pixel (px, py); null if the output is empty. */
export function unitNear(state: State, px: number, py: number): { ux: number; uy: number } | null {
  const rs = rows(state.stack);
  const n = outputSize(state.stack);
  if (n === 0) return null;
  const { r, j } = rs.length ? rs[rs.length - 1] : { r: 1, j: 1 };
  const pick = (p: number) => Math.max(0, Math.min(n - 1, Math.round((p - (r - 1) / 2) / j)));
  return { ux: pick(px), uy: pick(py) };
}

/** Input pixel under a point in SVG coordinates, or null outside the input. */
export function pixelAt(x: number, y: number): { px: number; py: number } | null {
  const px = Math.floor((x - IX) / CELL);
  const py = Math.floor((y - IY) / CELL);
  return px >= 0 && py >= 0 && px < INPUT && py < INPUT ? { px, py } : null;
}

export function svg(state: State): string {
  const n = outputSize(state.stack);
  const parts: string[] = [];
  parts.push(`<text class="receptive-stack-label" x="${IX}" y="14">input, ${INPUT} × ${INPUT} pixels</text>`);
  parts.push(`<rect class="receptive-stack-frame" data-input="1" x="${IX}" y="${IY}" width="${INPUT * CELL}" height="${INPUT * CELL}"/>`);
  if (n > 0) {
    const f = field(state.stack, state.ux, state.uy);
    for (let y = f.y0; y <= f.y1; y++) {
      for (let x = f.x0; x <= f.x1; x++) {
        const c = f.cx[x] * f.cy[y];
        const px = IX + x * CELL;
        const py = IY + y * CELL;
        if (c === 0) parts.push(`<rect class="receptive-stack-hole" x="${px + 1.5}" y="${py + 1.5}" width="${CELL - 3}" height="${CELL - 3}"/>`);
        else parts.push(`<rect class="receptive-stack-heat" x="${px}" y="${py}" width="${CELL}" height="${CELL}" fill-opacity="${(0.12 + 0.88 * (c / f.max)).toFixed(3)}"/>`);
      }
    }
    parts.push(
      `<rect class="receptive-stack-box" x="${IX + f.x0 * CELL}" y="${IY + f.y0 * CELL}" width="${(f.x1 - f.x0 + 1) * CELL}" height="${(f.y1 - f.y0 + 1) * CELL}"/>`,
    );
  }
  const g = outGeom(n);
  parts.push(`<text class="receptive-stack-label" x="${OX}" y="14">output, ${n} × ${n}</text>`);
  if (n > 0) {
    parts.push(`<g class="receptive-stack-out" role="grid" aria-label="Output units; pick one with the arrow keys or a click">`);
    for (let y = 0; y < n; y++) {
      parts.push(`<g role="row">`);
      for (let x = 0; x < n; x++) {
        const sel = x === state.ux && y === state.uy;
        parts.push(
          `<rect class="receptive-stack-unit${sel ? " receptive-stack-sel" : ""}" role="gridcell" data-x="${x}" data-y="${y}" x="${g.x + x * g.cell}" y="${g.y + y * g.cell}" width="${g.cell}" height="${g.cell}" tabindex="${sel ? 0 : -1}" aria-selected="${sel}" aria-label="Output unit column ${x + 1}, row ${y + 1}"/>`,
        );
      }
      parts.push(`</g>`);
    }
    parts.push(`</g>`);
  } else {
    parts.push(`<text class="receptive-stack-label" x="${OX}" y="${IY + 20}">no output: the stack</text><text class="receptive-stack-label" x="${OX}" y="${IY + 36}">is wider than the input</text>`);
  }
  // Legend under the output map.
  const ly = IY + Math.max(n > 0 ? n * g.cell : 40, 40) + 22;
  parts.push(
    `<rect class="receptive-stack-heat" x="${OX}" y="${ly - 9}" width="10" height="10" fill-opacity="1"/><text class="receptive-stack-small" x="${OX + 15}" y="${ly}">most paths</text>`,
    `<rect class="receptive-stack-heat" x="${OX}" y="${ly + 7}" width="10" height="10" fill-opacity="0.15"/><text class="receptive-stack-small" x="${OX + 15}" y="${ly + 16}">fewest</text>`,
    `<rect class="receptive-stack-hole" x="${OX + 1.5}" y="${ly + 24.5}" width="7" height="7"/><text class="receptive-stack-small" x="${OX + 15}" y="${ly + 32}">no path</text>`,
  );
  return `<svg class="receptive-stack-svg" viewBox="0 0 ${W} ${H}" role="group" aria-label="Input pixels shaded by the number of paths to the picked output unit">${parts.join("")}</svg>`;
}

const pct = (x: number) => `${Math.round(100 * x)}%`;

export function readout(state: State): string {
  const n = outputSize(state.stack);
  if (n === 0) return "The stack's last layer has no units at this input size. Remove a layer or shrink a kernel, stride or dilation.";
  const f = field(state.stack, state.ux, state.uy);
  const wx = f.x1 - f.x0 + 1;
  const area = wx * (f.y1 - f.y0 + 1);
  const holes = f.holes ? `${f.holes} of its ${area} pixels are reached by no path (gridding).` : "Every pixel in it is reached.";
  const centre = wx >= 4 ? ` The middle half of the window along each side, a quarter of its area, receives ${pct(f.centre)} of the ${f.total.toLocaleString("en-US")} paths.` : "";
  return `Unit (${state.ux + 1}, ${state.uy + 1}) sees a ${wx} × ${f.y1 - f.y0 + 1} window. ${holes}${centre}`;
}

export function render(props: { stack?: string } = {}): string {
  const state = initialState(props.stack);
  return [
    `<figure class="receptive-stack" data-stack="${esc(props.stack ?? "")}">`,
    `<div class="receptive-stack-tablewrap" data-part="table">${table(state, true)}</div>`,
    `<div class="receptive-stack-add" data-part="add">${addButton(state, true)}</div>`,
    `<div class="receptive-stack-plot" data-part="svg">${svg(state)}</div>`,
    `<p class="receptive-stack-readout" data-part="readout" aria-live="polite">${esc(readout(state))}</p>`,
    `<figcaption>Each row is one layer with no padding; r, j and n are its receptive field, the spacing of its units in input pixels, and its output size. With every kernel weight set to 1, the shading counts the paths from each input pixel to the picked output unit, which equals the unit's gradient with respect to that pixel. Pooling is counted as average pooling.</figcaption>`,
    `</figure>`,
  ].join("");
}

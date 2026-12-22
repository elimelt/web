// Markup for the floating point clobber figure. The build renders the
// default scenario (all three changes, an interrupt before the fourth store)
// as computed by the emulator, with the controls disabled; the client redraws
// from these functions when the reader moves the interrupt or flips a switch.

import { esc } from "../../shared/format";
import { ascii, BUF, hex, positionOf, run, storeWidth, type Exec, type Phase, type Result, type Switches } from "./model";

export interface State {
  sw: Switches;
  /** Byte offset of the store before which the interrupt arrives (64: after the loop), or null for none. */
  offset: number | null;
}

export const initialState = (): State => ({ sw: { fpu: true, noSave: true, copy: true }, offset: 24 });

export const compute = (s: State): Result => run(s.sw, positionOf(s.sw, s.offset));

// ---- The buffer.

const LEFT = 46;
const CELL = 36;
const CELL_H = 30;
const BAND = 20;
const ROW = BAND + CELL_H + 8;

/** Geometry for a layout with perRow bytes per row: 16 on the page, 8 on a phone. */
function geo(perRow: number) {
  const rows = BUF / perRow;
  return {
    perRow,
    rows,
    w: LEFT + perRow * CELL + 10,
    h: rows * ROW + 4,
    cellX: (i: number) => LEFT + (i % perRow) * CELL,
    rowY: (r: number) => r * ROW + BAND,
  };
}

/** Offsets at which an interrupt can be placed: each store's start, and the end of the loop. */
export function tickOffsets(sw: Switches): number[] {
  const w = storeWidth(sw);
  const out: number[] = [];
  for (let o = 0; o <= BUF; o += w) out.push(o);
  return out;
}

export function bufferSvg(s: State, res: Result, perRow = 16): string {
  const { rows: ROWS, w: W, h: H, cellX, rowY } = geo(perRow);
  const PER_ROW = perRow;
  const tickXY = (o: number): [number, number] =>
    o === BUF ? [LEFT + PER_ROW * CELL, rowY(ROWS - 1)] : [cellX(o), rowY(Math.floor(o / PER_ROW))];
  const parts: string[] = [];
  const w = res.width;
  const corrupt = new Set(res.corrupt);
  for (let r = 0; r < ROWS; r++)
    parts.push(`<text class="fpc-off" x="${LEFT - 8}" y="${rowY(r) + CELL_H / 2 + 5}" text-anchor="end">+${r * PER_ROW}</text>`);
  for (let i = 0; i < BUF; i++) {
    const x = cellX(i);
    const y = rowY(Math.floor(i / PER_ROW));
    const v = res.buf[i];
    const cls = corrupt.has(i) ? "fpc-cell fpc-bad" : "fpc-cell";
    parts.push(
      `<rect class="${cls}" x="${x + 1}" y="${y}" width="${CELL - 2}" height="${CELL_H}" rx="3"/>`,
      `<text class="fpc-byte${corrupt.has(i) ? " fpc-bad-t" : ""}" x="${x + CELL / 2}" y="${y + CELL_H / 2 + 5}" text-anchor="middle">${v.toString(16).padStart(2, "0")}</text>`,
    );
  }
  // Store boundaries.
  for (let i = 0; i < BUF; i += w) {
    if (i % PER_ROW === 0) continue;
    const x = cellX(i);
    const y = rowY(Math.floor(i / PER_ROW));
    parts.push(`<line class="fpc-sep" x1="${x}" x2="${x}" y1="${y - 2}" y2="${y + CELL_H + 2}"/>`);
  }
  // Ticks, one per store, where the interrupt can be fired.
  const offs = tickOffsets(s.sw);
  offs.forEach((o, k) => {
    const [x, y] = tickXY(o);
    const sel = s.offset === o;
    const name = o === BUF ? "after the last store" : `before store ${k + 1} (byte ${o})`;
    parts.push(
      `<g class="fpc-tick${sel ? " fpc-sel" : ""}" data-off="${o}" tabindex="${sel || (s.offset === null && k === 0) ? 0 : -1}" role="radio" aria-checked="${sel}" aria-label="Interrupt ${name}">`,
      `<rect class="fpc-hit" x="${x - 9}" y="${y - BAND}" width="18" height="${BAND + CELL_H}"/>`,
      sel
        ? `<line class="fpc-irq" x1="${x}" x2="${x}" y1="${y - 6}" y2="${y + CELL_H + 4}"/><path class="fpc-bolt" d="M${x + 1} ${y - BAND + 1} l-6 9 h5 l-3 8 l8 -11 h-5 l3 -6 z"/>`
        : `<path class="fpc-tri" d="M${x - 5} ${y - 10} h10 l-5 7 z"/>`,
      `</g>`,
    );
  });
  return `<svg class="fpc-svg fpc-svg-${perRow}" viewBox="0 0 ${W} ${H}" role="radiogroup" aria-label="The 64-byte buffer after RtlZeroMemory returns. Each triangle is a store; choose one to fire the interrupt before it.">${parts.join("")}</svg>`;
}

/** Both layouts; the stylesheet shows one. */
export const buffers = (s: State, res: Result) => bufferSvg(s, res, 16) + bufferSvg(s, res, 8);

// ---- The three code excerpts, each with its switch.

const CODE: Record<keyof Switches, { label: string; on: string; off: string }> = {
  fpu: {
    label: "RtlZeroMemory and RtlCopyMemory use the FP register",
    on: "mov f0, 0\nloop:\n  mov [edi], f0\n  add edi, 8",
    off: "xor eax, eax\nloop:\n  mov [edi], eax\n  add edi, 4",
  },
  noSave: {
    label: "Interrupt entry skips the FP state",
    on: "push eax, ecx, esi, edi\ncall handler\npop  edi, esi, ecx, eax\niret",
    off: "push eax, ecx, esi, edi\nfsave  [save area]\ncall handler\nfrstor [save area]\npop  edi, esi, ecx, eax\niret",
  },
  copy: {
    label: "The handler calls RtlCopyMemory",
    on: "handler:\n  ...\n  call RtlCopyMemory\n  ret",
    off: "handler:\n  ...\n  ret",
  },
};

export function codeBlocks(s: State): string {
  return (Object.keys(CODE) as Array<keyof Switches>)
    .map((k, i) => {
      const c = CODE[k];
      const on = s.sw[k];
      return `<div class="fpc-code" data-on="${on}"><label class="fpc-switch"><input type="checkbox" name="${k}"${on ? " checked" : ""} disabled> <span>${i + 1}. ${esc(c.label)}</span></label><pre data-part="code-${k}">${esc(on ? c.on : c.off)}</pre></div>`;
    })
    .join("");
}

export const codeText = (s: State, k: keyof Switches) => (s.sw[k] ? CODE[k].on : CODE[k].off);

// ---- The trace, grouped by phase.

const reg8 = (b: number[]) => {
  if (b.every((x) => x === b[0])) return `${b[0].toString(16).padStart(2, "0")} ×${b.length}`;
  if (b.every((x) => x >= 32 && x < 127)) return `"${ascii(b)}"`;
  return hex(b);
};

const PHASE_NAMES: Record<Phase, string> = {
  zero: "RtlZeroMemory",
  entry: "interrupt entry",
  handler: "handler",
  exit: "return",
  resume: "RtlZeroMemory resumes",
};

export function traceRows(res: Result): string {
  const groups: Exec[][] = [];
  for (const e of res.trace) {
    const g = groups[groups.length - 1];
    if (g && g[0].phase === e.phase) g.push(e);
    else groups.push([e]);
  }
  return groups
    .map((g) => {
      const last = g[g.length - 1];
      const stores = g.filter((e) => e.wrote !== undefined);
      let what: string;
      if (g[0].phase === "zero" || g[0].phase === "resume") {
        const load = g.find((e) => e.wrote === undefined);
        const span = stores.length
          ? `${stores.length} store${stores.length === 1 ? "" : "s"}, bytes ${stores[0].wrote}–${stores[stores.length - 1].wrote! + res.width - 1}`
          : "";
        what = [load ? `<code>${esc(load.text)}</code>` : "", span].filter(Boolean).join(", then ");
      } else if (g[0].phase === "handler" && g.length > 1) {
        what = `RtlCopyMemory: ${g.length / 2} loads and stores through <code>${res.width === 8 ? "f0" : "eax"}</code>`;
      } else what = `<code>${esc(last.text)}</code>`;
      return `<tr data-phase="${g[0].phase}"><th scope="row">${PHASE_NAMES[g[0].phase]}</th><td>${what}</td><td class="fpc-reg">${esc(reg8(last.f0))}</td><td class="fpc-reg">${esc(reg8(last.eax))}</td></tr>`;
    })
    .join("");
}

export function summary(s: State, res: Result): string {
  const n = res.corrupt.length;
  if (s.offset === null) return `No interrupt: the buffer is all zero.`;
  if (!n) return `All ${BUF} bytes are zero.`;
  const first = res.corrupt[0];
  const val = res.buf.slice(BUF - res.width);
  return `<b>${n} of ${BUF} bytes are not zero</b>, from byte ${first}, the interrupted store, to the end. Each ${res.width}-byte store wrote ${esc(reg8(val))}, the copy's last load. Nothing faults here; the damage shows only when the buffer is read.`;
}

export function traceTable(res: Result): string {
  return `<table class="fpc-trace"><thead><tr><th scope="col">Phase</th><th scope="col">Instructions</th><th scope="col">F0 after</th><th scope="col">EAX after</th></tr></thead><tbody data-part="trace">${traceRows(res)}</tbody></table>`;
}

const CAPTION =
  "An emulation of the failure, with a simplified instruction set; the handler's 32-byte source is sample data. Click a triangle on the buffer, or move along them with the arrow keys, to fire the interrupt before that store. Each switch turns one of the three changes on or off in the code it changes.";

export function render(): string {
  const s = initialState();
  const res = compute(s);
  return [
    `<figure class="fp-clobber">`,
    `<div class="fpc-top"><span class="fpc-title">Buffer after <code>RtlZeroMemory(buf, 64)</code> returns</span><button type="button" name="none" disabled>No interrupt</button></div>`,
    `<div class="fpc-buf" data-part="buf">${buffers(s, res)}</div>`,
    `<p class="fpc-sum" data-part="summary" aria-live="polite">${summary(s, res)}</p>`,
    `<div class="fpc-codes">${codeBlocks(s)}</div>`,
    `<div class="fpc-tw" data-part="table">${traceTable(res)}</div>`,
    `<figcaption>${CAPTION}</figcaption>`,
    `</figure>`,
  ].join("");
}

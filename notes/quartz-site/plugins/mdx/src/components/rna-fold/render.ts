// Markup for the RNA fold. The build renders the default sequence's fold, so
// the page shows a finished figure before the script runs; the client redraws
// from the same functions as the reader edits the sequence or points at a
// pair or a cell.

import { esc } from "../../shared/format";
import { DEFAULT_SEQ, dotBracket, fold, MAX_LEN, sanitize, traceback, type Cell, type Fold, type Pair } from "./model";

export const W = 640;
const PAD = 12;
/** Arc area height; letters sit below it and the OPT triangle below them. */
const AH = 158;
const BY = AH + 17;
const TY = AH + 28;
const TRI = (W - 2 * PAD) / 2;
export const H = TY + TRI + 6;

export type Focus = { kind: "cell"; i: number; j: number } | { kind: "pair"; t: number; j: number } | null;

export const spacing = (n: number): number => Math.min(28, (W - 2 * PAD) / Math.max(n, 1));
export const xs = (k: number, n: number): number => W / 2 + (k - (n - 1) / 2) * spacing(n);
const cellCenter = (i: number, j: number, n: number): [number, number] => {
  const sp = spacing(n);
  return [(xs(i, n) + xs(j, n)) / 2, TY + ((j - i) * sp) / 2 + sp / 2];
};

const key = (c: Cell): string => `${c.i},${c.j}`;

function arc(t: number, j: number, n: number, cls: string, focusable: boolean, disabled: boolean, label: string): string {
  const x1 = xs(t, n);
  const x2 = xs(j, n);
  const rx = (x2 - x1) / 2;
  const ry = Math.min(rx * 0.52, AH - 8);
  const d = `M${x1} ${AH}A${rx} ${ry} 0 0 1 ${x2} ${AH}`;
  const attrs = focusable ? ` tabindex="${disabled ? -1 : 0}" role="button" aria-label="${esc(label)}"${disabled ? ` aria-disabled="true"` : ""}` : "";
  return `<g class="${cls}" data-t="${t}" data-j="${j}"${attrs}><path class="rna-fold-arc-hit" d="${d}"/><path class="rna-fold-arc-line" d="${d}"/></g>`;
}

export function svg(f: Fold, focus: Focus, disabled: boolean): string {
  const n = f.n;
  const sp = spacing(n);
  const parts: string[] = [];
  if (n === 0) {
    return `<svg class="rna-fold-svg" viewBox="0 0 ${W} ${H}" role="group" aria-label="Empty sequence"><text class="rna-fold-empty" x="${W / 2}" y="${AH}" text-anchor="middle">Type a sequence of A, C, G and U.</text></svg>`;
  }
  const full = traceback(f);
  const root: Cell = { i: 0, j: n - 1 };

  // Which cells and arcs to emphasize.
  let focusCell: Cell = root;
  let path = new Set<string>();
  let sub: Pair[] | null = null;
  let focusPair: { t: number; j: number } | null = null;
  if (focus?.kind === "cell") {
    focusCell = { i: focus.i, j: focus.j };
    sub = traceback(f, focus.i, focus.j);
  } else if (focus?.kind === "pair") {
    const p = full.find((q) => q.t === focus.t && q.j === focus.j);
    if (p) {
      focusPair = p;
      focusCell = p.cell;
      path = new Set(p.path.map(key));
    }
  }

  // The OPT triangle.
  let max = 0;
  for (let i = 0; i < n; i++) for (let j = i; j < n; j++) max = Math.max(max, f.opt[i][j]);
  const cells: string[] = [];
  const h = sp / 2;
  const showNums = sp >= 16;
  for (let i = 0; i < n; i++) {
    for (let j = i; j < n; j++) {
      const [cx, cy] = cellCenter(i, j, n);
      const v = f.opt[i][j];
      const short = j - i < 5;
      const k = key({ i, j });
      const cls = `rna-fold-cell${short ? " rna-fold-short" : ""}${path.has(k) ? " rna-fold-path" : ""}${focusCell.i === i && focusCell.j === j ? " rna-fold-cur" : ""}`;
      const op = short ? 1 : (0.06 + (max ? (0.62 * v) / max : 0)).toFixed(3);
      cells.push(`<path class="${cls}" data-i="${i}" data-j="${j}" d="M${cx} ${cy - h}L${cx + h} ${cy}L${cx} ${cy + h}L${cx - h} ${cy}Z" style="fill-opacity:${op}"/>`);
      if (showNums && !short) cells.push(`<text class="rna-fold-num" x="${cx}" y="${cy}" dominant-baseline="central" text-anchor="middle">${v}</text>`);
    }
  }
  // The focused cell again, on top, so its outline is not covered by neighbours.
  {
    const [cx, cy] = cellCenter(focusCell.i, focusCell.j, n);
    cells.push(`<path class="rna-fold-cur-ring" d="M${cx} ${cy - h}L${cx + h} ${cy}L${cx} ${cy + h}L${cx - h} ${cy}Z"/>`);
  }
  const gridLabel = `Table OPT(i, j), one diamond per interval of bases, below the midpoint of the interval. The focused cell is OPT(${focusCell.i + 1}, ${focusCell.j + 1}) = ${f.opt[focusCell.i][focusCell.j]}. Arrow keys move along and across the table.`;
  parts.push(`<g class="rna-fold-grid" tabindex="${disabled ? -1 : 0}" role="group" aria-label="${esc(gridLabel)}"${disabled ? ` aria-disabled="true"` : ""}>${cells.join("")}</g>`);

  // Interval bracket for a focused cell.
  if (focus?.kind === "cell") {
    const x1 = xs(focus.i, n) - sp / 2 + 1;
    const x2 = xs(focus.j, n) + sp / 2 - 1;
    parts.push(`<rect class="rna-fold-span" x="${x1}" y="${AH + 3}" width="${x2 - x1}" height="${BY - AH + 4}"/>`);
  }

  // Arcs: the full optimum, and a focused cell's own optimum over its interval on top.
  for (const p of full) {
    const sel = focusPair && focusPair.t === p.t && focusPair.j === p.j;
    const dim = sub !== null;
    const label = `Pair ${p.t + 1}–${p.j + 1}, ${f.seq[p.t]}–${f.seq[p.j]}, chosen at OPT(${p.cell.i + 1}, ${p.cell.j + 1})`;
    parts.push(arc(p.t, p.j, n, `rna-fold-arc${sel ? " rna-fold-arc-sel" : ""}${dim ? " rna-fold-arc-dim" : ""}`, true, disabled, label));
  }
  if (sub) for (const p of sub) parts.push(arc(p.t, p.j, n, "rna-fold-arc rna-fold-arc-sub", false, disabled, ""));

  // Bases.
  const paired = new Set<number>();
  for (const p of sub ?? full) paired.add(p.t).add(p.j);
  for (let k = 0; k < n; k++) {
    const x = xs(k, n);
    parts.push(
      `<g class="rna-fold-base${paired.has(k) ? " rna-fold-paired" : ""}" data-k="${k}"><rect class="rna-fold-base-hit" x="${x - sp / 2}" y="${AH + 2}" width="${sp}" height="${BY - AH + 6}"/><text x="${x}" y="${BY}" text-anchor="middle">${f.seq[k]}</text></g>`,
    );
  }
  const label = `Arc diagram of the maximum pairing of ${n} bases, ${full.length} pairs, above the table of OPT values.`;
  return `<svg class="rna-fold-svg" viewBox="0 0 ${W} ${H}" role="group" aria-label="${label}">${parts.join("")}</svg>`;
}

export function readout(f: Fold, focus: Focus): string {
  const n = f.n;
  if (n === 0) return `<p>No bases.</p>`;
  const full = traceback(f);
  const lines = [
    `<p><strong>OPT(1, ${n}) = ${f.opt[0][n - 1]}</strong> pair${f.opt[0][n - 1] === 1 ? "" : "s"}. <code class="rna-fold-db">${dotBracket(n, full)}</code></p>`,
  ];
  if (focus?.kind === "cell") {
    const { i, j } = focus;
    const v = f.opt[i][j];
    let why: string;
    if (j - i < 5) why = `The interval has ${j - i + 1} base${j - i ? "s" : ""}, too short for a pair with four bases inside, so OPT is 0.`;
    else if (f.choice[i][j] === -1) why = `Base ${j + 1} (${f.seq[j]}) is unpaired in the chosen optimum: OPT(${i + 1}, ${j + 1}) = OPT(${i + 1}, ${j}) = ${f.opt[i][j - 1]}.`;
    else {
      const t = f.choice[i][j];
      const a = t > i ? f.opt[i][t - 1] : 0;
      const b = f.opt[t + 1][j - 1];
      why = `Base ${j + 1} (${f.seq[j]}) pairs with base ${t + 1} (${f.seq[t]}): 1 + OPT(${i + 1}, ${t}) + OPT(${t + 2}, ${j}) = 1 + ${a} + ${b}, more than OPT(${i + 1}, ${j}) = ${f.opt[i][j - 1]}.`;
    }
    lines.push(`<p>OPT(${i + 1}, ${j + 1}) = ${v}, the most pairs within bases ${i + 1} to ${j + 1}, drawn in the accent color above. ${why}</p>`);
  } else if (focus?.kind === "pair") {
    const p = full.find((q) => q.t === focus.t && q.j === focus.j);
    if (p) {
      lines.push(
        `<p>Pair ${p.t + 1}–${p.j + 1} (${f.seq[p.t]}–${f.seq[p.j]}) was chosen by the maximum at OPT(${p.cell.i + 1}, ${p.cell.j + 1}); the traceback reached that cell from OPT(1, ${n}) through ${p.path.length - 1} other cell${p.path.length === 2 ? "" : "s"}, outlined in the table.</p>`,
      );
    }
  } else {
    lines.push(`<p>Point at an arc to see the cell that chose it and the traceback to it, or at a cell to see the optimum over its interval.</p>`);
  }
  return lines.join("");
}

export interface Props {
  seq?: string;
}

export function render(props: Props = {}): string {
  const seq = sanitize(typeof props.seq === "string" && props.seq ? props.seq : DEFAULT_SEQ) || DEFAULT_SEQ;
  const f = fold(seq);
  return [
    `<figure class="rna-fold" data-seq="${seq}">`,
    `<label class="rna-fold-input"><span>Sequence</span><input type="text" name="seq" value="${seq}" maxlength="${MAX_LEN + 10}" spellcheck="false" autocomplete="off" autocapitalize="characters" disabled></label>`,
    `<div class="rna-fold-plot" data-part="plot">${svg(f, null, true)}</div>`,
    `<div class="rna-fold-readout" data-part="readout" aria-live="polite">${readout(f, null)}</div>`,
    `<div class="rna-fold-actions"><button type="button" name="restore" disabled>Restore tRNA bases 1–30</button><span class="rna-fold-hint" data-part="help">Type or paste up to ${MAX_LEN} bases (T is read as U), or click a base to change it. The table takes the keyboard: arrows move the focused cell.</span></div>`,
    `<figcaption>Maximum pairing by the interval recurrence above, computed in the browser. Arcs are the pairs of the optimum a traceback returns, preferring an unpaired last base on ties; each diamond is OPT(i, j) for the bases above it, shaded by value, and the grey rows nearest the bases are intervals too short to hold a pair. The default sequence is bases 1 to 30 of yeast tRNA-Phe.</figcaption>`,
    `</figure>`,
  ].join("");
}

// Markup for the Huffman figure: controls, entropy and average code length,
// a note on the next merge, and the forest after k merges drawn as a
// dendrogram beside one row per character (count, ideal length, codeword).

import { esc, num } from "../../shared/format";
import { countSymbols, huffman, leavesUnder, partialCodes, type Huffman } from "./model";
import { PRESETS } from "./presets";

export const MAX_CHARS = 5000;
export const ROW = 20; // px per character row, in the SVG and in the CSS grid
const TW = 100; // SVG viewBox width; stretched to the column, strokes do not scale
const PAD = 3;

export interface State {
  preset: number; // index into PRESETS, or -1 once the reader edits the text
  text: string;
  k: number; // merges shown
}

export function startState(presetId?: string): State {
  const i = Math.max(0, PRESETS.findIndex((p) => p.id === presetId));
  return { preset: i, text: PRESETS[i].text, k: Number.MAX_SAFE_INTEGER };
}

export const build = (s: State): Huffman => huffman(countSymbols(s.text.slice(0, MAX_CHARS)));

/** A visible stand-in for whitespace and control characters. */
export function glyph(sym: string): string {
  if (sym === " ") return "␣";
  if (sym === "\n") return "↵";
  if (sym === "\t") return "⇥";
  const cp = sym.codePointAt(0)!;
  if (cp < 32 || cp === 127) return `U+${cp.toString(16).toUpperCase().padStart(4, "0")}`;
  return sym;
}

const quoted = (h: Huffman, id: number) => {
  const n = h.leaves.length;
  if (id < n) return `“${esc(glyph(h.leaves[id].sym))}”`;
  return `a tree of ${leavesUnder(h, id).length} characters`;
};

const weightOf = (h: Huffman, id: number) => (id < h.leaves.length ? h.leaves[id].count : h.merges[id - h.leaves.length].weight);

export function stats(h: Huffman): string {
  if (!h.total) return `<span>Type some text to build a code.</span>`;
  const n = h.leaves.length;
  return [
    `<span><b>${h.total}</b> characters, <b>${n}</b> distinct</span>`,
    `<span>entropy <i>H</i> = <b>${num(h.entropy, 3)}</b> bits/char</span>`,
    `<span>Huffman <i>L</i> = <b>${num(h.average, 3)}</b> bits/char</span>`,
    `<span><i>L</i> − <i>H</i> = <b>${num(h.average - h.entropy, 3)}</b></span>`,
    `<span>fixed length: <b>${Math.max(1, Math.ceil(Math.log2(n)))}</b> bits/char</span>`,
  ].join("");
}

export function note(h: Huffman, k: number): string {
  const m = h.merges.length;
  if (!h.total) return "";
  if (!m) return `One distinct character: the code still spends one bit on each, though <i>H</i> = 0.`;
  if (k >= m)
    return `All ${m} merges done. A codeword is the path from the root on the left to the character (upper branch 0, lower branch 1), so its length is the character's depth.`;
  const next = h.merges[k];
  return `Merge ${k + 1} of ${m} joins the two lightest trees, <span class="hb-hot">${quoted(h, next.one)} (${weightOf(h, next.one)})</span> and <span class="hb-hot">${quoted(h, next.zero)} (${weightOf(h, next.zero)})</span>, into one of weight ${next.weight}, and puts 1 and 0 in front of their codewords.`;
}

export function counter(h: Huffman, k: number): string {
  return `merge ${Math.min(k, h.merges.length)} of ${h.merges.length}`;
}

function tree(h: Huffman, k: number): string {
  const n = h.leaves.length;
  const m = h.merges.length;
  const H = n * ROW;
  const rowOf = new Array(n);
  h.rows.forEach((id, r) => (rowOf[id] = r));
  const y: number[] = [];
  const x: number[] = [];
  for (let i = 0; i < n; i++) {
    y[i] = (rowOf[i] + 0.5) * ROW;
    x[i] = TW;
  }
  h.merges.forEach((mg, j) => {
    y[n + j] = (y[mg.zero] + y[mg.one]) / 2;
    x[n + j] = TW - ((TW - PAD) * (j + 1)) / m;
  });
  const hot = new Set<number>(); // nodes in the two trees the next merge joins
  if (k < m) {
    const mark = (id: number) => {
      hot.add(id);
      if (id >= n) (mark(h.merges[id - n].zero), mark(h.merges[id - n].one));
    };
    mark(h.merges[k].zero);
    mark(h.merges[k].one);
  }
  const merged = new Set<number>(); // nodes that already have a parent
  const out: string[] = [];
  for (let j = 0; j < Math.min(k, m); j++) {
    const mg = h.merges[j];
    const id = n + j;
    merged.add(mg.zero).add(mg.one);
    const cls = j === k - 1 ? "hb-new" : hot.has(id) ? "hb-hotline" : "hb-line";
    const f = (v: number) => v.toFixed(2);
    out.push(
      `<path class="${cls}" d="M${f(x[mg.zero])} ${f(y[mg.zero])}H${f(x[id])}V${f(y[mg.one])}H${f(x[mg.one])}"/>`,
    );
  }
  // stubs for the roots of the current forest, so a lone leaf or tree still shows
  for (let id = 0; id < n + Math.min(k, m); id++) {
    if (merged.has(id)) continue;
    const cls = hot.has(id) ? "hb-hotline" : id === n + k - 1 ? "hb-new" : "hb-line";
    out.push(`<path class="${cls}" d="M${x[id].toFixed(2)} ${y[id].toFixed(2)}h${-PAD}"/>`);
  }
  return `<svg class="hb-tree" viewBox="0 0 ${TW} ${H}" preserveAspectRatio="none" style="grid-row:2 / -1;grid-column:1;height:${H}px" aria-hidden="true">${out.join("")}</svg>`;
}

export function grid(h: Huffman, k: number): string {
  const n = h.leaves.length;
  if (!n) return "";
  const kk = Math.min(k, h.merges.length);
  const codes = partialCodes(h, kk);
  const fresh = new Set<number>(kk > 0 && h.merges.length ? leavesUnder(h, n + kk - 1) : []);
  const maxLen = Math.max(...h.lengths);
  const cells: string[] = [
    `<span class="hb-head" style="grid-row:1;grid-column:2">char</span>`,
    `<span class="hb-head hb-num" style="grid-row:1;grid-column:3">count</span>`,
    `<span class="hb-head hb-num" style="grid-row:1;grid-column:4">log₂(1/<i>p</i>)</span>`,
    `<span class="hb-head" style="grid-row:1;grid-column:5">codeword</span>`,
  ];
  h.rows.forEach((id, r) => {
    const leaf = h.leaves[id];
    const row = r + 2;
    const c = codes[id];
    const code = fresh.has(id) ? `<b class="hb-bit">${c[0]}</b>${c.slice(1)}` : c;
    const g = glyph(leaf.sym);
    cells.push(
      `<span class="hb-sym${g !== leaf.sym ? " hb-ws" : ""}" style="grid-row:${row};grid-column:2">${esc(g)}</span>`,
      `<span class="hb-num" style="grid-row:${row};grid-column:3">${leaf.count}</span>`,
      `<span class="hb-num" style="grid-row:${row};grid-column:4">${num(Math.log2(h.total / leaf.count), 2)}</span>`,
      `<span class="hb-code" style="grid-row:${row};grid-column:5">${code || "&nbsp;"}</span>`,
    );
  });
  return `<div class="hb-grid" style="grid-template-rows:auto repeat(${n}, ${ROW}px);--hb-code:${maxLen}">${tree(h, kk)}${cells.join("")}</div>`;
}

export function bits(h: Huffman, text: string): string {
  if (!h.total) return "";
  const utf8 = new TextEncoder().encode(text.slice(0, MAX_CHARS)).length;
  const coded = h.leaves.reduce((s, l, i) => s + l.count * h.lengths[i], 0);
  return `Encoded with this code the text takes <b>${coded}</b> bits, against <b>${8 * utf8}</b> as UTF-8 and a floor of ${num(h.entropy * h.total, 1)} bits (<i>N</i>·<i>H</i>) for any code that sends each character with its own codeword, not counting the cost of sending the code.`;
}

const option = (i: number, label: string, on: boolean) => `<option value="${i}"${on ? " selected" : ""}>${esc(label)}</option>`;

export function render(props: { preset?: string }): string {
  const s = startState(props.preset);
  const h = build(s);
  const k = h.merges.length;
  return [
    `<figure class="hb" data-preset="${esc(PRESETS[s.preset].id)}">`,
    `<div class="hb-controls">`,
    `<label class="hb-field">Text <select name="preset" disabled>${PRESETS.map((p, i) => option(i, p.label, i === s.preset)).join("")}${option(-1, "Your own text", false)}</select></label>`,
    `</div>`,
    `<details class="hb-edit"><summary>Show or edit the text</summary><textarea name="text" rows="4" spellcheck="false" disabled>${esc(s.text)}</textarea></details>`,
    `<p class="hb-source" data-part="source">${esc(PRESETS[s.preset].source)}</p>`,
    `<div class="hb-stats" data-part="stats">${stats(h)}</div>`,
    `<div class="hb-step">`,
    `<button type="button" name="back" aria-label="Undo one merge" disabled>◀</button>`,
    `<button type="button" name="play" disabled>Play</button>`,
    `<button type="button" name="next" aria-label="Do one merge" disabled>▶</button>`,
    `<input type="range" name="k" min="0" max="${k}" value="${k}" aria-label="Number of merges" disabled>`,
    `<output name="counter">${counter(h, k)}</output>`,
    `</div>`,
    `<p class="hb-note" data-part="note">${note(h, k)}</p>`,
    `<div class="hb-scroll" data-part="grid">${grid(h, k)}</div>`,
    `<p class="hb-note" data-part="bits">${bits(h, s.text)}</p>`,
    `<figcaption>Huffman's algorithm run in the browser on the character counts of the text. Each merge joins the two trees of least total count (orange), the new one drawn further left; the bits it adds are in bold. log₂(1/<i>p</i>) is the length an ideal code would give each character, and <i>H</i> is its average; <i>L</i> averages the actual codeword lengths. Equal counts are ordered characters first (by code point), then trees (oldest first).</figcaption>`,
    `</figure>`,
  ].join("");
}

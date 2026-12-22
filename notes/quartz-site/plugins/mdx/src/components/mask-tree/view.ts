// Markup for the constrained-decoding figure, shared by the build-time render
// and the browser. Orange is what per-step masking samples; blue is exact
// sampling from the model conditioned on the constraint.

import { esc } from "../../shared/format";
import { choices, pathTo, solve, tv, type Tree } from "./model";

export type ViewState = { prompt: number; node: number };

export function pct(x: number): string {
  if (x <= 0) return "0%";
  if (x < 0.001) return "<0.1%";
  if (x >= 0.995) return `${(x * 100).toFixed(0)}%`;
  return `${(x * 100).toFixed(1)}%`;
}

const shown = (piece: string) => esc(piece.replace(/▁/g, "␣"));

const bar = (cls: string, x: number) =>
  `<span class="mt-track"><span class="mt-fill ${cls}" style="width:${Math.max(0, Math.min(100, x * 100)).toFixed(2)}%"></span></span>`;

export function promptLabel(tree: Tree, i: number): string {
  return `${i + 1}: “${tree.prompts[i].word}”`;
}

export function draw(tree: Tree, st: ViewState): { context: string; bars: string; explorer: string; readout: string } {
  const pr = tree.prompts[st.prompt];
  const K = tree.words.length;
  const s = solve(pr.rows, K);
  const truth = tree.words.indexOf(pr.word);

  const context =
    `<p class="mt-ctx"><span class="mt-ctx-text">…${esc(pr.ctx)}</span> <span class="mt-blank">${esc(pr.word)}</span></p>`;

  const order = [...Array(K).keys()]
    .filter((k) => Math.max(s.exact[k], s.masked[k]) >= 0.005 || k === truth)
    .sort((a, b) => s.exact[b] - s.exact[a]);
  const bars =
    `<div class="mt-bars" role="table" aria-label="Distribution over the allowed words">` +
    order
      .map(
        (k) =>
          `<div class="mt-brow" role="row"><span class="mt-word${k === truth ? " mt-truth" : ""}" role="rowheader">${esc(tree.words[k])}</span>` +
          `<span class="mt-pair" role="cell">${bar("mt-masked", s.masked[k])}<span class="mt-num">${pct(s.masked[k])}</span>` +
          `${bar("mt-exact", s.exact[k])}<span class="mt-num">${pct(s.exact[k])}</span></span></div>`,
      )
      .join("") +
    `</div>`;

  const node = Math.min(st.node, pr.rows.length - 1);
  const path = pathTo(tree.parent, node);
  const crumbs = path
    .map((j, idx) =>
      idx === 0
        ? `<button type="button" name="node" data-v="${j}" aria-pressed="${j === node}" disabled>start</button>`
        : `<button type="button" name="node" data-v="${j}" aria-pressed="${j === node}" disabled>${shown(tree.pieces[j])}</button>`,
    )
    .join(`<span class="mt-sep" aria-hidden="true">›</span>`);
  const { list, z } = choices(pr.rows, s.c, node);
  const top = list.filter((ch) => Math.max(ch.masked, ch.exact, ch.p) >= 0.001);
  const rest = list.length - top.length;
  const rowsHtml = top
    .map((ch) => {
      const label =
        ch.kind === "cont"
          ? `<button type="button" name="node" data-v="${ch.target}" disabled>${shown(tree.pieces[ch.target])}</button>`
          : `<span class="mt-end">ends <b>${esc(tree.words[ch.target])}</b></span>`;
      return (
        `<tr><td>${label}</td><td class="mt-n">${pct(ch.p)}</td>` +
        `<td class="mt-n mt-cm">${pct(ch.masked)}</td><td class="mt-n mt-ce">${pct(ch.exact)}</td></tr>`
      );
    })
    .join("");
  const here = tree.text[node] ? `“${esc(tree.text[node].replace(/ /g, "␣"))}”` : "nothing yet";
  const explorer =
    `<div class="mt-crumbs" role="group" aria-label="Path">${crumbs}</div>` +
    `<p class="mt-here">Decoded so far: ${here}. The mask removes <b>${pct(1 - z)}</b> of the model's next-token probability here. ` +
    `An unconstrained sample from this point ends in an allowed word with probability <b>${pct(s.c[node])}</b>.</p>` +
    `<div class="mt-scroll"><table class="mt-table"><thead><tr><th>Next token</th><th>Model</th><th>Masked</th><th>Exact</th></tr></thead>` +
    `<tbody>${rowsHtml}</tbody></table></div>` +
    (rest > 0 ? `<p class="mt-more">${rest} more allowed choices, each below 0.1%.</p>` : "");

  const readout =
    `<p>The model gives the allowed words ${pct(s.pl)} of its probability at this point in the text. ` +
    `Masking puts ${pct(s.masked[truth])} on the word that actually follows, exact conditioning ${pct(s.exact[truth])}; ` +
    `total variation distance between the two: ${tv(s.exact, s.masked).toFixed(2)}.</p>`;
  return { context, bars, explorer, readout };
}

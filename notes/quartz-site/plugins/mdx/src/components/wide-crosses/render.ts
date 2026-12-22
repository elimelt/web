// Markup for the Wide & Deep crosses figure. The build trains the three
// models with no crosses chosen; the client retrains whenever the reader
// toggles a cross in the wide tower and redraws from these functions.

import { esc } from "../../shared/format";
import { cell, excess, fit, floor, G, GENRES, isUnseen, KINDS, SEEN_CELLS, simulate, trueP, type Data, type Kind, type Result } from "./model";

export interface State {
  data: Data;
  crosses: Set<number>;
  show: Kind;
  results: Record<Kind, Result>;
  /** The pair described in the readout, or null. */
  focus: number | null;
}

export const DATA = simulate();

export function results(data: Data, crosses: Set<number>, deep?: Result): Record<Kind, Result> {
  return {
    wide: fit("wide", data, crosses),
    deep: deep ?? fit("deep", data, crosses),
    joint: fit("joint", data, crosses),
  };
}

export function initialState(): State {
  const crosses = new Set<number>();
  return { data: DATA, crosses, show: "joint", results: results(DATA, crosses), focus: null };
}

const ABBR = ["Act", "Adv", "SF", "Thr", "Hor", "Com", "Rom", "Dra"];
export const kindName: Record<Kind, string> = { wide: "Wide only", deep: "Deep only", joint: "Wide & Deep" };
const HEAT_MAX = 0.1;

export function grid(s: State): string {
  const r = s.results[s.show];
  const head = `<span class="wide-crosses-corner" aria-hidden="true">user ↓ movie →</span>` + ABBR.map((a, h) => `<span class="wide-crosses-colhead" title="${GENRES[h]}">${a}</span>`).join("");
  const rows: string[] = [];
  for (let g = 0; g < G; g++) {
    rows.push(`<span class="wide-crosses-rowhead" title="${GENRES[g]}">${ABBR[g]}</span>`);
    for (let h = 0; h < G; h++) {
      const c = cell(g, h);
      const on = s.crosses.has(c);
      const unseen = isUnseen(c);
      const ex = Math.max(0, excess(c, r.prob[c]));
      const heat = Math.min(1, ex / HEAT_MAX);
      const label = `Cross ${GENRES[g]} fans AND ${GENRES[h]} movie: ${on ? "in the wide tower" : "not used"}${unseen ? ", never seen in training" : `, ${s.data.train.n[c]} training ratings`}. ${kindName[s.show]} excess loss ${ex.toFixed(3)}.`;
      rows.push(
        `<button type="button" class="wide-crosses-cell${on ? " wide-crosses-on" : ""}${unseen ? " wide-crosses-unseen" : ""}" data-cell="${c}" aria-pressed="${on}" aria-label="${esc(label)}" style="--heat:${(heat * 100).toFixed(1)}%" disabled>${on ? "×" : ""}</button>`,
      );
    }
  }
  return `<div class="wide-crosses-grid" role="group" aria-label="Candidate crosses: user's top genre by movie genre">${head}${rows.join("")}</div>`;
}

export function losses(s: State): string {
  const fl = floor(s.data);
  const max = Math.max(0.12, ...KINDS.flatMap((k) => [s.results[k].seen - fl.seen, s.results[k].unseen - fl.unseen]));
  const bar = (x: number, cls: string) => `<span class="wide-crosses-track"><span class="${cls}" style="width:${((100 * Math.max(0, x)) / max).toFixed(1)}%"></span></span>`;
  const rows = KINDS.map((k) => {
    const r = s.results[k];
    const on = s.show === k;
    return [
      `<button type="button" class="wide-crosses-model${on ? " wide-crosses-shown" : ""}" name="show" value="${k}" aria-pressed="${on}" disabled>`,
      `<span class="wide-crosses-mname">${kindName[k]}</span>`,
      bar(r.seen - fl.seen, "wide-crosses-seen"),
      `<span class="wide-crosses-num">${r.seen.toFixed(3)}</span>`,
      bar(r.unseen - fl.unseen, "wide-crosses-unseenbar"),
      `<span class="wide-crosses-num">${r.unseen.toFixed(3)}</span>`,
      `</button>`,
    ].join("");
  }).join("");
  return [
    `<div class="wide-crosses-lhead"><span></span><span>held-out log loss, seen pairs</span><span>never-seen pairs</span></div>`,
    rows,
    `<p class="wide-crosses-floor">Bars show loss above the true model's: ${fl.seen.toFixed(3)} on seen pairs, ${fl.unseen.toFixed(3)} on never-seen pairs.</p>`,
  ].join("");
}

/** The learned embeddings of the model on show, drawn on one plane. */
export function embeddings(s: State): string {
  const W = 200;
  const H = 150;
  if (s.show === "wide") return `<svg class="wide-crosses-emb" viewBox="0 0 ${W} ${H}" role="img" aria-label="The wide-only model has no embeddings."><text class="wide-crosses-none" x="${W / 2}" y="${H / 2}" text-anchor="middle">no embeddings in the wide-only model</text></svg>`;
  const p = s.results[s.show].params;
  const pts = [...p.U.map((v, g) => ({ v, g, user: true })), ...p.V.map((v, g) => ({ v, g, user: false }))];
  const R = Math.max(1e-6, ...pts.map((q) => Math.hypot(q.v[0], q.v[1])));
  const sx = (x: number) => W / 2 + (x / R) * (W / 2 - 30);
  const sy = (y: number) => H / 2 - (y / R) * (H / 2 - 14);
  const parts = [`<line class="wide-crosses-axis" x1="${W / 2}" y1="4" x2="${W / 2}" y2="${H - 4}"/><line class="wide-crosses-axis" x1="4" y1="${H / 2}" x2="${W - 4}" y2="${H / 2}"/>`];
  for (const q of pts) {
    const x = sx(q.v[0]);
    const y = sy(q.v[1]);
    parts.push(
      q.user ? `<circle class="wide-crosses-u" cx="${x}" cy="${y}" r="3.5"/>` : `<rect class="wide-crosses-v" x="${x - 3.2}" y="${y - 3.2}" width="6.4" height="6.4"/>`,
      `<text class="wide-crosses-elabel${q.user ? " wide-crosses-ulabel" : ""}" x="${q.user ? x - 6 : x + 6}" y="${y + 3}" text-anchor="${q.user ? "end" : "start"}">${ABBR[q.g]}</text>`,
    );
  }
  return `<svg class="wide-crosses-emb" viewBox="0 0 ${W} ${H}" role="img" aria-label="Learned 2-d embeddings of user genres (circles) and movie genres (squares) in the ${kindName[s.show]} model.">${parts.join("")}</svg>`;
}

export function readout(s: State): string {
  if (s.focus === null) {
    const n = s.crosses.size;
    const unseen = [...s.crosses].filter(isUnseen).length;
    return `${n} cross${n === 1 ? "" : "es"} in the wide tower${unseen ? `, ${unseen} on never-seen pairs` : ""}. Point at a pair for its numbers.`;
  }
  const c = s.focus;
  const g = Math.floor(c / G);
  const h = c % G;
  const ps = (["wide", "deep", "joint"] as Kind[]).map((k) => `${kindName[k]} ${s.results[k].prob[c].toFixed(2)}`).join(", ");
  return `<strong>${GENRES[g]} fans, ${GENRES[h]} movies</strong>: ${isUnseen(c) ? "no training ratings" : `${s.data.train.n[c]} training ratings`}. P(like) true ${trueP(c).toFixed(2)}; ${ps}.`;
}

export interface Props {
  caption?: unknown;
}

const CAPTION =
  "Simulated ratings from a known model: a rank-2 genre taste, three genre pairs with an idiosyncratic effect, and eight pairs (dashed) with no training ratings. Click a pair to add or remove its cross; the three models retrain in the browser (400 full-batch Adam steps). Cell shading is the excess log loss of the model chosen at the top over the true probabilities.";

export function render(props: Props = {}): string {
  const s = initialState();
  const caption = typeof props.caption === "string" ? props.caption : CAPTION;
  return [
    `<figure class="wide-crosses">`,
    `<div class="wide-crosses-out"><div class="wide-crosses-title">Output: σ(wide + deep)</div><div class="wide-crosses-losses" data-part="losses">${losses(s)}</div></div>`,
    `<div class="wide-crosses-towers">`,
    `<div class="wide-crosses-tower wide-crosses-widetower"><div class="wide-crosses-title">Wide: one-hot genres + chosen crosses</div>${`<div data-part="grid">${grid(s)}</div>`}`,
    `<div class="wide-crosses-actions"><button type="button" name="all" disabled>Cross every seen pair</button><button type="button" name="clear" disabled>Clear</button></div></div>`,
    `<div class="wide-crosses-tower wide-crosses-deeptower"><div class="wide-crosses-title">Deep: 2-d genre embeddings</div><div data-part="emb">${embeddings(s)}</div>`,
    `<p class="wide-crosses-key"><span class="wide-crosses-kc"></span>user's top genre <span class="wide-crosses-kv"></span>movie genre</p></div>`,
    `</div>`,
    `<div class="wide-crosses-inputs"><span>input: user's top genre</span><span>input: movie genre</span></div>`,
    `<p class="wide-crosses-readout" data-part="readout">${readout(s)}</p>`,
    `<figcaption>${esc(caption)}</figcaption>`,
    `</figure>`,
  ].join("");
}

export { SEEN_CELLS };

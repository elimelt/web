// Markup for the LightGCN graph figure. The build renders the example graph
// with u1 selected and K = 2; the client redraws the same parts from these
// functions as the reader toggles edges, picks users and changes K.

import { esc } from "../../shared/format";
import { exampleGraph, lengths, MAX_K, scores, threeWalks, userDegree, weight, type Graph, type Score } from "./model";

export interface State {
  g: Graph;
  user: number;
  K: number;
  /** The item whose score is explained in the readout; null picks the top unseen item. */
  focus: number | null;
}

export const initialState = (): State => ({ g: exampleGraph(), user: 0, K: 2, focus: null });

export const W = 480;
const UX = 40;
const IX = 196;
const BX0 = 232;
const BX1 = 420;
const TOP = 46;
const STEP = 31;
export const H = TOP + STEP * 9 + 18;
const iy = (i: number): number => TOP + STEP * i;
const uy = (g: Graph, u: number): number => TOP + ((STEP * (g.items - 1)) * u) / Math.max(1, g.users - 1);

export const uname = (u: number): string => `u${u + 1}`;
export const iname = (i: number): string => `i${i + 1}`;
const fmt = (x: number, d = 3): string => (x === 0 ? "0" : x.toFixed(d));

/** The item the readout explains: the focused one, else the best unseen item, else the best item. */
export function explained(s: State, list: Score[]): Score {
  if (s.focus !== null) return list[s.focus];
  const unseen = list.filter((x) => !x.seen);
  const pool = unseen.length ? unseen : list;
  return pool.reduce((a, b) => (b.total > a.total ? b : a));
}

export function svg(s: State): string {
  const { g, user, K } = s;
  const list = scores(g, user, K);
  // Scale to the best unseen item, since those are the recommendations; an
  // item the user already has usually scores far higher and is cut at the edge.
  const unseenMax = Math.max(0, ...list.filter((x) => !x.seen).map((x) => x.total));
  const max = unseenMax > 0 ? unseenMax : Math.max(1e-9, ...list.map((x) => x.total));
  const focusItem = explained(s, list).item;
  const parts: string[] = [];
  parts.push(
    `<text class="lightgcn-graph-head" x="${UX}" y="18" text-anchor="middle">users</text>`,
    `<text class="lightgcn-graph-head" x="${IX}" y="18" text-anchor="middle">items</text>`,
    `<text class="lightgcn-graph-head" x="${BX0}" y="18">score of ${uname(user)}, K = ${K}</text>`,
  );
  // Edges first, the selected user's on top with their weights.
  const mine: string[] = [];
  for (let u = 0; u < g.users; u++) {
    for (let i = 0; i < g.items; i++) {
      if (!g.adj[u][i]) continue;
      const line = `<line class="lightgcn-graph-edge${u === user ? " lightgcn-graph-mine" : ""}" x1="${UX + 12}" y1="${uy(g, u)}" x2="${IX - 12}" y2="${iy(i)}"/>`;
      if (u !== user) parts.push(line);
      else {
        const t = 0.78;
        const x = UX + 12 + (IX - UX - 24) * t;
        const y = uy(g, u) + (iy(i) - uy(g, u)) * t;
        mine.push(line, `<text class="lightgcn-graph-w" x="${x}" y="${y - 3}" text-anchor="middle">${weight(g, u, i).toFixed(2)}</text>`);
      }
    }
  }
  parts.push(...mine);
  for (let u = 0; u < g.users; u++) {
    const sel = u === user;
    const deg = userDegree(g, u);
    parts.push(
      `<g class="lightgcn-graph-node lightgcn-graph-user${sel ? " lightgcn-graph-sel" : ""}" data-user="${u}" tabindex="0" role="button" aria-pressed="${sel}" aria-label="${uname(u)}, ${deg} item${deg === 1 ? "" : "s"}${sel ? ", selected" : ", select"}">`,
      `<circle class="lightgcn-graph-hit" cx="${UX}" cy="${uy(g, u)}" r="15"/>`,
      `<circle class="lightgcn-graph-dot" cx="${UX}" cy="${uy(g, u)}" r="11"/>`,
      `<text x="${UX}" y="${uy(g, u) + 4.5}" text-anchor="middle">${uname(u)}</text></g>`,
    );
  }
  const scale = (v: number) => ((BX1 - BX0) * v) / max;
  for (const sc of list) {
    const i = sc.item;
    const y = iy(i);
    const on = g.adj[user][i];
    parts.push(
      `<g class="lightgcn-graph-node lightgcn-graph-item${on ? " lightgcn-graph-on" : ""}${i === focusItem ? " lightgcn-graph-focus" : ""}" data-item="${i}" tabindex="0" role="button" aria-pressed="${on}" aria-label="${iname(i)}: ${on ? "remove" : "add"} edge from ${uname(user)}. Score ${fmt(sc.total)}${on ? ", already seen" : ""}.">`,
      `<rect class="lightgcn-graph-hit" x="${IX - 16}" y="${y - 15}" width="32" height="30"/>`,
      `<rect class="lightgcn-graph-dot" x="${IX - 12}" y="${y - 11}" width="24" height="22" rx="4"/>`,
      `<text x="${IX}" y="${y + 4.5}" text-anchor="middle">${iname(i)}</text></g>`,
      `<g class="lightgcn-graph-row${i === focusItem ? " lightgcn-graph-focus" : ""}" data-row="${i}"><rect class="lightgcn-graph-hit" x="${BX0 - 4}" y="${y - 15}" width="${W - BX0 + 4}" height="30"/>`,
    );
    let x = BX0;
    for (const p of sc.parts) {
      const w = Math.min(scale(p.value), BX1 - x);
      if (w > 0.05) parts.push(`<rect class="lightgcn-graph-bar lightgcn-graph-m${p.m}${on ? " lightgcn-graph-seenbar" : ""}" x="${x}" y="${y - 8}" width="${w}" height="16"/>`);
      x += w;
    }
    if (scale(sc.total) > BX1 - BX0 + 0.5) parts.push(`<path class="lightgcn-graph-cut" d="M${BX1 - 5} ${y - 10}l5 10l-5 10"/>`);
    parts.push(`<text class="lightgcn-graph-val" x="${x + 4}" y="${y + 4.5}">${fmt(sc.total)}</text></g>`);
  }
  const label = `Bipartite graph of ${g.users} users and ${g.items} items with scores of ${uname(user)} for every item at K = ${K}.`;
  return `<svg class="lightgcn-graph-svg" viewBox="0 0 ${W} ${H}" role="group" aria-label="${label}">${parts.join("")}</svg>`;
}

export function legend(K: number): string {
  return [1, 3, 5]
    .map((m) => `<span class="lightgcn-graph-key${lengths(K).includes(m) ? "" : " lightgcn-graph-off"}"><i class="lightgcn-graph-m${m}"></i>${m} edge${m === 1 ? "" : "s"}</span>`)
    .join("") + `<span class="lightgcn-graph-key lightgcn-graph-pale"><i></i>already an edge</span>`;
}

export function readout(s: State): string {
  const { g, user, K } = s;
  const list = scores(g, user, K);
  const sc = explained(s, list);
  const i = sc.item;
  const parts = sc.parts.map((p) => `walks of ${p.m} edge${p.m === 1 ? "" : "s"} ${fmt(p.value)}`).join(", ");
  const head = `<strong>${uname(user)} → ${iname(i)}</strong>: score ${fmt(sc.total)}${parts ? ` (${parts})` : ""}${sc.seen ? "; already an edge" : ""}.`;
  let body: string;
  if (K === 0) body = "With K = 0 each embedding is its own one-hot vector, so every user-item score is 0.";
  else if (K === 1) body = sc.seen ? "With K = 1 only the direct edge contributes." : "With K = 1 only direct edges contribute, so an item the user has not interacted with scores 0.";
  else {
    const ws = threeWalks(g, user, i);
    if (!ws.length) body = "No walk of three edges reaches it from this user.";
    else {
      const top = ws
        .slice(0, 3)
        .map((w) => `${uname(user)}–${iname(w.via[0])}–${uname(w.via[1])}–${iname(i)} ${w.weight.toFixed(3)}`)
        .join(", ");
      body = `${ws.length} walk${ws.length === 1 ? "" : "s"} of three edges ${ws.length === 1 ? "reaches" : "reach"} it; the heaviest: ${top}. Each weight is the product of the three edge weights.`;
    }
  }
  return `<p>${head}</p><p>${body}</p>`;
}

export interface Props {
  caption?: unknown;
}

const CAPTION =
  "LightGCN propagation computed in the browser on an illustrative graph. Click a user to select it, and click an item to add or remove its edge to that user. Edge weights are 1/√(|N_u||N_i|). Layer-0 embeddings are one-hot and untrained; bars split each score by walk length.";

export function render(props: Props = {}): string {
  const s = initialState();
  const caption = typeof props.caption === "string" ? props.caption : CAPTION;
  return [
    `<figure class="lightgcn-graph">`,
    `<div class="lightgcn-graph-top"><div class="lightgcn-graph-legend" data-part="legend">${legend(s.K)}</div>`,
    `<div class="lightgcn-graph-k" role="group" aria-label="Layers K"><span>layers K</span>`,
    `<button type="button" name="k-down" aria-label="Fewer layers" disabled>−</button><output name="k" aria-live="polite">${s.K}</output>`,
    `<button type="button" name="k-up" aria-label="More layers" disabled>+</button></div></div>`,
    `<div class="lightgcn-graph-plot" data-part="svg">${svg(s)}</div>`,
    `<div class="lightgcn-graph-readout" data-part="readout" aria-live="polite">${readout(s)}</div>`,
    `<figcaption>${esc(caption)}</figcaption>`,
    `</figure>`,
  ].join("");
}

export { MAX_K };

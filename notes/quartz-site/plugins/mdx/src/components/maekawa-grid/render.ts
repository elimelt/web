// Markup for Maekawa's quorum matrix. Everything is drawn from the state
// (the quorums and which processes request), so the build renders the note's
// N = 7 example finished and the client redraws the same parts.

import { esc } from "../../shared/format";
import { DEFAULT_PRESET, MAX_N, MIN_N, messages, pairsWithoutCommonVoter, PRESETS, searchDeadlock, type Quorums, type Search } from "./model";

export interface State {
  q: Quorums;
  requesting: boolean[];
  preset: string;
}

export const initialState = (preset = DEFAULT_PRESET): State => {
  const key = preset in PRESETS ? preset : DEFAULT_PRESET;
  const q = PRESETS[key].make();
  return { q, requesting: q.map(() => true), preset: key };
};

export const P = (i: number) => `P${i + 1}`;
const list = (xs: string[]) => (xs.length <= 1 ? xs.join("") : `${xs.slice(0, -1).join(", ")} and ${xs[xs.length - 1]}`);

export function derive(s: State): { pairs: [number, number][]; search: Search } {
  const req = s.requesting.flatMap((on, i) => (on ? [i] : []));
  return { pairs: pairsWithoutCommonVoter(s.q), search: searchDeadlock(s.q, req) };
}

export function matrix(s: State, d = derive(s), live = false): string {
  const n = s.q.length;
  const dis = live ? "" : " disabled";
  const dl = d.search.deadlock;
  const bad = new Set(d.pairs.flat());
  const waitCell = new Set(dl?.cycle.map((c) => `${c.proc}:${c.voter}`) ?? []);
  const head = `<tr><th scope="col" class="maekawa-grid-corner">asks →</th>${Array.from({ length: n }, (_, v) => `<th scope="col">${v + 1}</th>`).join("")}<th scope="col" class="maekawa-grid-stat" title="voters asked">K</th><th scope="col" class="maekawa-grid-stat" title="messages per entry">msgs</th></tr>`;
  const rows = s.q
    .map((row, i) => {
      const cells = Array.from({ length: n }, (_, v) => {
        const on = row.includes(v);
        const held = dl && dl.holder[v] === i;
        const wait = waitCell.has(`${i}:${v}`);
        const cls = ["maekawa-grid-cell", on ? "maekawa-grid-on" : "", held ? "maekawa-grid-held" : "", wait ? "maekawa-grid-wait" : ""].filter(Boolean).join(" ");
        const note = held ? ", holds this vote in the deadlock" : wait ? ", waiting for this vote in the deadlock" : "";
        return `<td><button type="button" class="${cls}" data-i="${i}" data-v="${v}" aria-pressed="${on}" aria-label="${P(i)} asks voter ${v + 1}${note}"${dis}></button></td>`;
      }).join("");
      const k = row.length;
      return (
        `<tr class="${bad.has(i) ? "maekawa-grid-badrow" : ""}"><th scope="row"><label class="maekawa-grid-req" title="${P(i)} requests the critical section"><input type="checkbox" name="req" value="${i}"${s.requesting[i] ? " checked" : ""}${dis}>${P(i)}</label></th>` +
        `${cells}<td class="maekawa-grid-stat">${k}</td><td class="maekawa-grid-stat">${messages(s.q, i)}</td></tr>`
      );
    })
    .join("");
  const load = Array.from({ length: n }, (_, v) => s.q.filter((r) => r.includes(v)).length);
  const foot = `<tr class="maekawa-grid-load"><th scope="row" title="quorums that include this voter">in</th>${load.map((x) => `<td>${x}</td>`).join("")}<td></td><td></td></tr>`;
  return `<table class="maekawa-grid-matrix"><thead>${head}</thead><tbody>${rows}</tbody><tfoot>${foot}</tfoot></table>`;
}

export function intersection(s: State, d = derive(s)): string {
  if (!d.pairs.length) {
    const ks = s.q.map((r) => r.length);
    const msgs = s.q.map((_, i) => messages(s.q, i));
    const avg = msgs.reduce((a, b) => a + b, 0) / msgs.length;
    return `<p class="maekawa-grid-ok"><strong>Every two quorums share a voter</strong>, so no two processes can hold all their votes at once. K is ${Math.min(...ks) === Math.max(...ks) ? ks[0] : `${Math.min(...ks)} to ${Math.max(...ks)}`}; an entry takes ${Number.isInteger(avg) ? avg : avg.toFixed(1)} messages on average.</p>`;
  }
  const shown = d.pairs.slice(0, 5).map(([a, b]) => `${P(a)}–${P(b)}`);
  const more = d.pairs.length > 5 ? ` and ${d.pairs.length - 5} more` : "";
  const one = d.pairs.length === 1;
  return `<p class="maekawa-grid-bad"><strong>Not safe:</strong> ${one ? "the quorums of" : "these pairs of quorums share no voter:"} ${shown.join(", ")}${more}${one ? " share no voter" : ""}. Both processes of such a pair can collect all their votes and enter the critical section together.</p>`;
}

export function deadlockText(s: State, d = derive(s)): string {
  const { search } = d;
  const req = s.requesting.flatMap((on, i) => (on ? [i] : []));
  const who = req.length === s.q.length ? "every process requests at once" : req.length ? `${list(req.map(P))} request at once` : "no process requests";
  if (search.truncated) return `<p>With ${who}, the search stopped after ${search.states.toLocaleString("en-US")} states without finding a deadlock.</p>`;
  if (!search.deadlock) return `<p><strong>No deadlock</strong> when ${who}: all ${search.states.toLocaleString("en-US")} reachable vote assignments let every requester finish.</p>`;
  const dl = search.deadlock;
  const order = dl.grants
    .filter((g) => !dl.done.includes(g.to))
    .map((g) => `${g.voter + 1}→${P(g.to)}`)
    .join(", ");
  const first = dl.done.length ? `${list(dl.done.map(P))} enter${dl.done.length === 1 ? "s" : ""} and leave${dl.done.length === 1 ? "s" : ""}; then the` : "The";
  const cyc = dl.cycle.map((c) => `${P(c.proc)} waits for voter ${c.voter + 1}, held by ${P(c.waitsFor)}`).join("; ");
  return (
    `<p class="maekawa-grid-dead"><strong>Deadlock</strong> when ${who}, found among ${search.states.toLocaleString("en-US")} states. ${first} votes arrive as ${order} (voter→process). ` +
    `${cyc}.</p>`
  );
}

const R = 66;
const CX = 90;
const CY = 86;
export function cycleSvg(s: State, d = derive(s)): string {
  const n = s.q.length;
  const pos = (i: number) => {
    const a = -Math.PI / 2 + (2 * Math.PI * i) / n;
    return [CX + R * Math.cos(a), CY + R * Math.sin(a)];
  };
  const dl = d.search.deadlock;
  const inCycle = new Set(dl?.cycle.map((c) => c.proc) ?? []);
  const arrows = (dl?.cycle ?? [])
    .map((c) => {
      const [x1, y1] = pos(c.proc);
      const [x2, y2] = pos(c.waitsFor);
      const len = Math.hypot(x2 - x1, y2 - y1) || 1;
      const ux = (x2 - x1) / len;
      const uy = (y2 - y1) / len;
      // Bend each arrow a little so that two opposite arrows stay apart.
      const mx = (x1 + x2) / 2 - uy * 14;
      const my = (y1 + y2) / 2 + ux * 14;
      const sx = x1 + ux * 13;
      const sy = y1 + uy * 13;
      const ex = x2 - ux * 15;
      const ey = y2 - uy * 15;
      // The arrowhead follows the curve's tangent at its end.
      const tl = Math.hypot(ex - mx, ey - my) || 1;
      const tx = (ex - mx) / tl;
      const ty = (ey - my) / tl;
      const head = `M${(ex + tx * 2).toFixed(1)} ${(ey + ty * 2).toFixed(1)}L${(ex - tx * 7 - ty * 4).toFixed(1)} ${(ey - ty * 7 + tx * 4).toFixed(1)}L${(ex - tx * 7 + ty * 4).toFixed(1)} ${(ey - ty * 7 - tx * 4).toFixed(1)}Z`;
      return `<path class="maekawa-grid-arrow" d="M${sx.toFixed(1)} ${sy.toFixed(1)} Q${mx.toFixed(1)} ${my.toFixed(1)} ${ex.toFixed(1)} ${ey.toFixed(1)}"/><path class="maekawa-grid-headpath" d="${head}"/><text class="maekawa-grid-alabel" x="${(mx + (x1 + x2) / 2) / 2 - uy * 6}" y="${(my + (y1 + y2) / 2) / 2 + ux * 6 + 3}" text-anchor="middle">${c.voter + 1}</text>`;
    })
    .join("");
  const nodes = Array.from({ length: n }, (_, i) => {
    const [x, y] = pos(i);
    const cls = inCycle.has(i) ? " maekawa-grid-incycle" : dl?.done.includes(i) ? " maekawa-grid-done" : !s.requesting[i] ? " maekawa-grid-idle" : "";
    return `<g class="maekawa-grid-node${cls}"><circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="12"/><text x="${x.toFixed(1)}" y="${(y + 4).toFixed(1)}" text-anchor="middle">${P(i)}</text></g>`;
  }).join("");
  const label = dl ? `Wait-for graph: ${dl.cycle.map((c) => P(c.proc)).join(" → ")} → ${P(dl.cycle[0].proc)}` : "Wait-for graph: no cycle";
  return (
    `<svg class="maekawa-grid-svg" viewBox="0 0 180 186" role="img" aria-label="${esc(label)}">` +
    `${arrows}${nodes}<text class="maekawa-grid-cap" x="90" y="182" text-anchor="middle">${dl ? "wait-for cycle (arrow: waits for)" : "no wait-for cycle"}</text></svg>`
  );
}

export function sizeSelect(s: State, live = false): string {
  const opts = Array.from({ length: MAX_N - MIN_N + 1 }, (_, k) => k + MIN_N)
    .map((n) => `<option value="${n}"${n === s.q.length ? " selected" : ""}>${n}</option>`)
    .join("");
  const pre = [`<option value=""${s.preset ? "" : " selected"}>edited</option>`, ...Object.entries(PRESETS).map(([k, p]) => `<option value="${k}"${k === s.preset ? " selected" : ""}>${esc(p.label)}</option>`)].join("");
  const dis = live ? "" : " disabled";
  return (
    `<label>N <select name="n"${dis}>${opts}</select></label>` +
    `<label>quorums <select name="preset"${dis}>${pre}</select></label>` +
    `<button type="button" name="diagonal"${dis}>only itself</button>`
  );
}

export function render(props: { preset?: unknown } = {}): string {
  const s = initialState(typeof props.preset === "string" ? props.preset : DEFAULT_PRESET);
  const d = derive(s);
  return [
    `<figure class="maekawa-grid" data-preset="${s.preset}">`,
    `<div class="maekawa-grid-controls" data-part="controls">${sizeSelect(s)}</div>`,
    `<div class="maekawa-grid-body">`,
    `<div class="maekawa-grid-left" data-part="matrix">${matrix(s, d)}</div>`,
    `<div class="maekawa-grid-right" data-part="cycle">${cycleSvg(s, d)}</div>`,
    `</div>`,
    `<div class="maekawa-grid-report" aria-live="polite"><div data-part="safety">${intersection(s, d)}</div><div data-part="deadlock">${deadlockText(s, d)}</div></div>`,
    `<figcaption>Row i is the quorum of process i: the voters it asks. Clicking a cell adds or removes a voter, and the box beside a process sets whether it requests. ` +
      `The deadlock search covers every order in which the network can deliver the requests under basic voting (one vote per voter, no INQUIRE or RELINQUISH); ` +
      `a filled dot marks a vote held at the deadlock, a red ring a vote waited for. “msgs” counts request, grant and release to each voter other than the process itself.</figcaption>`,
    `</figure>`,
  ].join("");
}

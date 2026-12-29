// Markup: two maps of the same moment, and under each the whole history as a
// table of costs, one column a round.
import { DEST, INF, LINKS, NAMES, type Fate, type Moment, type Story } from "./model.ts";
import { R, XY, nameSvg } from "./geometry.ts";
import { LAST, OPENING, RULES, at, event, linkName, readout, story, type State } from "./state.ts";

const CLASS: Record<Fate, string> = { arrives: "ok", loops: "loop", dropped: "dead", "no route": "none" };

const cost = (m: Moment, v: number): string => (m.cost[v] >= INF ? "–" : String(m.cost[v]));

function linkSvg(i: number, down: boolean, live: boolean): string {
  const [[x1, y1], [x2, y2]] = LINKS[i].map((v) => XY[v]);
  const line = `x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}"`;
  const label = `${linkName(i)}, ${down ? "cut" : "up"}`;
  const cross = down ? `<path class="rm-cross" d="M-4-4 4 4M-4 4 4-4" transform="translate(${(x1 + x2) / 2} ${(y1 + y2) / 2})"/>` : "";
  return `<g class="rm-link${down ? " rm-down" : ""}" data-link="${i}" role="button" aria-label="${label}" aria-pressed="${down}"${live ? ' tabindex="0"' : ""}><title>${down ? "Repair" : "Cut"} ${linkName(i)}</title><line class="rm-hit" ${line}/><line class="rm-wire" ${line}/>${cross}</g>`;
}

function arrow(from: number, to: number, fate: Fate): string {
  const [x1, y1] = XY[from];
  const [x2, y2] = XY[to];
  const d = Math.hypot(x2 - x1, y2 - y1);
  const ux = (x2 - x1) / d;
  const uy = (y2 - y1) / d;
  // The arrow takes half of what the two circles leave free.
  const a = R;
  const b = a + (d - 2 * R) / 2 - 1;
  const p = (s: number, w: number) => `${(x1 + ux * s - uy * w).toFixed(1)} ${(y1 + uy * s + ux * w).toFixed(1)}`;
  return `<path class="rm-arrow rm-${CLASS[fate]}" d="M${p(a, 1.1)}L${p(b - 6, 1.1)}L${p(b - 6, 4)}L${p(b, 0)}L${p(b - 6, -4)}L${p(b - 6, -1.1)}L${p(a, -1.1)}Z"/>`;
}

export function mapSvg(m: Moment, down: number[], live: boolean): string {
  const links = LINKS.map((_, i) => linkSvg(i, down.includes(i), live)).join("");
  const arrows = m.hop.map((h, v) => (h === null || m.cost[v] >= INF ? "" : arrow(v, h, m.fate[v]))).join("");
  const routers = XY.map(([x, y], v) => {
    const kind = v === DEST ? "dest" : CLASS[m.fate[v]];
    return `<g class="rm-router rm-${kind}"><circle cx="${x}" cy="${y}" r="${R}"/><text class="rm-cost" x="${x}" y="${y + 4}">${v === DEST ? "" : cost(m, v)}</text>${nameSvg(v, NAMES[v], "rm-name")}</g>`;
  }).join("");
  return `<svg viewBox="0 0 320 192" role="group" aria-label="Map of the network">${links}${arrows}${routers}</svg>`;
}

/** Rows from the failure outwards, so that news reads downwards. */
const ORDER = [9, 6, 5, 7, 8, 4, 2, 3, 1, 0];

export function historyHtml(moments: Moment[], t: number, unit: string): string {
  const columns = Array.from({ length: LAST + 1 }, (_, i) => i);
  const head = columns.map((i) => `<th scope="col"${i === t ? ' class="rm-now"' : ""} data-t="${i}">${i}</th>`).join("");
  const rows = ORDER.map((v) => {
    const cells = columns.map((i) => {
      const m = at(moments, i);
      return `<td class="rm-${CLASS[m.fate[v]]}${i === t ? " rm-now" : ""}" data-t="${i}">${cost(m, v)}</td>`;
    });
    return `<tr><th scope="row">${NAMES[v]}</th>${cells.join("")}</tr>`;
  });
  return `<table><thead><tr><th scope="col">${unit}</th>${head}</tr></thead><tbody>${rows.join("")}</tbody></table>`;
}

export function views(s: State, live: boolean): Record<string, string> {
  const st: Story = story(s);
  const say = readout(s, st);
  return {
    event: event(st),
    "vector-say": say.vector,
    "flood-say": say.flood,
    "vector-map": mapSvg(at(st.vector, s.t), st.down, live),
    "flood-map": mapSvg(at(st.flood, s.t), st.down, live),
    "vector-history": historyHtml(st.vector, s.t, "round"),
    "flood-history": historyHtml(st.flood, s.t, "step"),
  };
}

export function render(): string {
  const v = views(OPENING, false);
  const slot = (tag: string, name: string, cls: string, extra = "") => `<${tag} class="${cls}" data-part="${name}"${extra}>${v[name]}</${tag}>`;
  const rules = RULES.map(({ rule, words }) => `<label><input type="radio" name="rm-rule" value="${rule}"${rule === OPENING.rule ? " checked" : ""} disabled><span>${words}</span></label>`).join("");
  return `<div class="rm-bar"><button type="button" name="back" disabled aria-label="One round back">‹</button><button type="button" name="on" disabled>Next round ›</button>${slot("p", "event", "rm-event", ' aria-live="polite"')}<p class="rm-do">Press a link on either map to cut or repair it.</p></div>
<div class="rm-pair">
<section aria-label="Distance vector: RIP"><h3>Distance vector (RIP) <small>one round is one regular update, 30 seconds</small></h3>${slot("p", "vector-say", "rm-say", ' aria-live="polite"')}${slot("div", "vector-map", "rm-map")}${slot("div", "vector-history", "rm-history")}
<fieldset class="rm-rule"><legend>Split horizon</legend>${rules}</fieldset></section>
<section aria-label="Link state: OSPF"><h3>Link state (OSPF) <small>one step is one link crossed</small></h3>${slot("p", "flood-say", "rm-say", ' aria-live="polite"')}${slot("div", "flood-map", "rm-map")}${slot("div", "flood-history", "rm-history")}</section>
</div>
<p class="rm-key"><span><b class="rm-ok">4</b> its packets arrive</span> <span><b class="rm-loop">4</b> its packets go in circles</span> <span><b class="rm-dead">4</b> its packets reach a router with no route</span> <span><b>–</b> knows no route</span></p>`;
}

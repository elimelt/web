// Markup for one graph kept three ways: the drawing, the lists and the table,
// with the ends of the picked edge or vertex marked alike in all three.

import { EDGES, N, START, lists, mark, table, type Pick } from "./model.ts";

const AT = [[20, 26], [20, 134], [108, 80], [204, 80], [204, 140]];
const NAMES = ["no", "one", "two", "three", "four"];
const list = (v: number): string => lists()[v].join(" and ").replace(/^(\d) and (\d) and/, "$1, $2 and");

const own = (words: string): string => `<span class="og-word og-own">${words}</span>`;
const other = (words: string): string => `<span class="og-word og-other">${words}</span>`;

export function caption(pick: Pick): string {
  if (pick.length === 2) {
    const [u, v] = pick;
    return `The edge between ${u} and ${v} is stored ${own(`once at ${u}`)} and ${other(`once at ${v}`)}.`;
  }
  const d = lists()[pick[0]].length;
  if (!d) return `Vertex ${pick[0]} has degree 0, so its list is empty and its row is all zeros.`;
  return `Vertex ${pick[0]} has degree ${d}, with ${own(`${NAMES[d]} ${d === 1 ? "entry" : "entries"}`)} in its own list and row. The same ${d === 1 ? "edge is" : "edges are"} also stored at ${other(list(pick[0]))}.`;
}

function drawing(pick: Pick): string {
  const lines = EDGES.map(([u, v]) => {
    const [x1, y1] = AT[u];
    const [x2, y2] = AT[v];
    const mx = (x1 + x2) / 2;
    const my = (y1 + y2) / 2;
    // The attributes are for readers without the style sheet, which overrides them.
    const half = (at: number, to: number) => {
      const kind = mark(pick, at, to);
      return `<line data-at="${at}" data-to="${to}" class="og-half${kind && ` og-${kind}`}" x1="${AT[at][0]}" y1="${AT[at][1]}" x2="${mx}" y2="${my}" stroke="currentColor" stroke-width="${kind ? 7 : 1.8}"/>`;
    };
    return `<g class="og-line" data-pick="${u}-${v}" aria-label="Edge between ${u} and ${v}">${half(u, v)}${half(v, u)}<line class="og-hit" x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}"/></g>`;
  });
  const dots = AT.map(([x, y], v) => `<g class="og-dot${pick.length === 1 && pick[0] === v ? " og-on" : ""}" data-pick="${v}" aria-label="Vertex ${v}"><circle cx="${x}" cy="${y}" r="15" fill="none" stroke="currentColor"/><text x="${x}" y="${y + 5}" text-anchor="middle" fill="currentColor" font-size="15">${v}</text></g>`);
  return `<svg viewBox="0 0 224 160" role="group" aria-label="Drawing of the graph">${lines.join("")}${dots.join("")}</svg>`;
}

const slot = (pick: Pick, at: number, to: number): string => {
  const kind = mark(pick, at, to);
  return `${kind && ` og-${kind}`}" data-at="${at}" data-to="${to}`;
};

function rows(pick: Pick): string {
  return lists()
    .map((l, at) => `<div class="og-list${pick.length === 1 && pick[0] === at ? " og-on" : ""}" data-row="${at}"><b>${at}</b>${l.map((to) => `<span class="og-entry${slot(pick, at, to)}">${to}</span>`).join("")}</div>`)
    .join("");
}

function grid(pick: Pick): string {
  const head = Array.from({ length: N }, (_, v) => `<th scope="col">${v}</th>`).join("");
  const body = table()
    .map((row, at) => `<tr class="${pick.length === 1 && pick[0] === at ? "og-on" : ""}" data-row="${at}"><th scope="row">${at}</th>${row.map((one, to) => (one ? `<td class="og-one${slot(pick, at, to)}">1</td>` : "<td>0</td>")).join("")}</tr>`)
    .join("");
  return `<table><thead><tr><th aria-hidden="true"></th>${head}</tr></thead><tbody>${body}</tbody></table>`;
}

export function render(pick: Pick = START): string {
  return `<div class="og-three">
<div class="og-way og-drawing"><p class="og-name">${EDGES.length} edges</p>${drawing(pick)}</div>
<div class="og-way"><p class="og-name">${lists().flat().length} entries</p><div class="og-lists">${rows(pick)}</div></div>
<div class="og-way"><p class="og-name">${table().flat().filter(Boolean).length} ones</p>${grid(pick)}</div>
</div>
<p class="og-caption" data-part="caption" aria-live="polite">${caption(pick)}</p>`;
}

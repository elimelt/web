// Markup of a ledger: a drawing of the papers within two links, and one row
// for each paper the second layer sums over. The build prints the ledger with
// nobody taken out; the client redraws it with the same functions.

import { TOPICS, alone, argmax, indexOf, ledger, links, papers, type Out } from "./model.ts";

/** Bars reach the edge of their cell at this score, in every state of both ledgers. */
export const REACH = 2.9;

export const signed = (x: number): string => {
  const t = Math.abs(x).toFixed(2);
  return t === "0.00" ? "0.00" : `${x < 0 ? "−" : "+"}${t}`;
};

/** The right topic, and the wrong one the network gives before or after the links. */
export function pair(i: number): [number, number] {
  const right = papers[i].label;
  const answers = [ledger(i).answer, argmax(alone(i))];
  return [right, answers.find((a) => a !== right)!];
}

const kind = (label: number, [right, wrong]: [number, number]): string => (label === right ? "right" : label === wrong ? "wrong" : "other");

const cell = (x: number, side: string): string => {
  const w = (Math.min(Math.abs(x), REACH) / REACH) * 50;
  return `<td class="gl-${side}"><span class="gl-num">${signed(x)}</span><span class="gl-lane" aria-hidden="true"><i style="width:${w.toFixed(1)}%;left:${(x < 0 ? 50 - w : 50).toFixed(1)}%"></i></span></td>`;
};

const SIZE = 250;
const MID = SIZE / 2;
/** The drawing is turned by this much, which keeps links clear of the papers they don't join (tested). */
const TURN = (-84 * Math.PI) / 180;

/** The paper in the middle, its neighbours around it, and their neighbours outside. A paper outside
 * that several neighbours share stands with the middle one, after that one's own. */
export function layout(i: number): Map<number, [number, number]> {
  const near = [...links[i]].sort((a, b) => papers[a].id - papers[b].id);
  const at = new Map<number, [number, number]>([[i, [MID, MID]]]);
  const far = new Map(near.map((n) => [n, [] as number[]]));
  const outside = new Set(near.flatMap((n) => links[n]).filter((j) => j !== i && !near.includes(j)));
  const share = (j: number): number[] => near.filter((n) => links[n].includes(j));
  for (const j of [...outside].sort((a, b) => share(a).length - share(b).length)) {
    const s = share(j);
    far.get(s[(s.length - 1) >> 1])!.push(j);
  }
  const slots = near.map((n) => Math.max(1.6, far.get(n)!.length));
  const total = slots.reduce((a, b) => a + b, 0);
  const spot = (r: number, a: number): [number, number] => [MID + r * Math.cos(a), MID + r * Math.sin(a)];
  let start = TURN - Math.PI / 2 - (Math.PI * slots[0]) / total;
  near.forEach((n, k) => {
    const span = (2 * Math.PI * slots[k]) / total;
    at.set(n, spot(60, start + span / 2));
    const kids = far.get(n)!;
    kids.forEach((j, q) => at.set(j, spot(112, start + (span * (q + 0.5)) / kids.length)));
    start += span;
  });
  return at;
}

export function drawing(i: number, out: Out): string {
  const at = layout(i);
  const topics = pair(i);
  const near = new Set(links[i]);
  const lines: string[] = [];
  const inner = (j: number): boolean => j === i || near.has(j);
  for (const a of at.keys()) {
    for (const b of links[a]) {
      // A link between two papers outside is never used: two rounds don't reach that far.
      if (b < a || !at.has(b) || !(inner(a) || inner(b))) continue;
      const [x1, y1] = at.get(a)!;
      const [x2, y2] = at.get(b)!;
      lines.push(`<line${out.has(a) || out.has(b) ? ' class="gl-cut"' : ""} x1="${x1.toFixed(1)}" y1="${y1.toFixed(1)}" x2="${x2.toFixed(1)}" y2="${y2.toFixed(1)}"/>`);
    }
  }
  const dots = [...at].map(([j, [x, y]]) => {
    const named = inner(j);
    const cls = `gl-${kind(papers[j].label, topics)}${out.has(j) ? " gl-gone" : ""}${named ? "" : " gl-far"}`;
    const text = named ? `<text x="${x.toFixed(1)}" y="${(y + 4).toFixed(1)}">${papers[j].id}</text>` : "";
    return `<g class="${cls}"><rect x="${(x - (named ? 23 : 6)).toFixed(1)}" y="${(y - (named ? 11 : 6)).toFixed(1)}" width="${named ? 46 : 12}" height="${named ? 22 : 12}" rx="${named ? 11 : 6}"/>${text}</g>`;
  });
  return `<svg viewBox="0 0 ${SIZE} ${SIZE}" role="img" aria-label="Paper ${papers[i].id}, its ${near.size} neighbors, and theirs">${lines.join("")}${dots.join("")}</svg>`;
}

export function key(i: number): string {
  const [right, wrong] = pair(i);
  const when = ledger(i).answer === wrong ? "with" : "without";
  return `<span class="gl-right"><b></b>${TOPICS[right]}: the correct topic</span><span class="gl-wrong"><b></b>${TOPICS[wrong]}: predicted ${when} links</span><span class="gl-other"><b></b>another topic</span>`;
}

export function body(i: number, out: Out, live: boolean): string {
  const topics = pair(i);
  const [right, wrong] = topics;
  const now = ledger(i, out);
  return [i, ...[...links[i]].sort((a, b) => papers[a].id - papers[b].id)]
    .map((j) => {
      const { id, label } = papers[j];
      const gone = out.has(j);
      const button =
        j === i ? "" : `<button type="button" data-id="${id}" aria-pressed="${gone}" aria-label="${gone ? "Put paper" : "Take paper"} ${id} ${gone ? "back" : "out"}"${live ? "" : " disabled"}>${gone ? "+" : "×"}</button>`;
      const name = `<th scope="row"><div>${button}<span class="gl-name">${j === i ? "itself" : id}<small class="gl-${kind(label, topics)}">${TOPICS[label]}</small></span></div></th>`;
      const row = now.rows.find((r) => r.paper === j);
      if (!row) return `<tr class="gl-gone">${name}<td>out</td><td></td><td></td></tr>`;
      return `<tr>${name}<td>${row.weight.toFixed(3)}</td>${cell(row.adds[right], "right")}${cell(row.adds[wrong], "wrong")}</tr>`;
    })
    .join("");
}

export function foot(i: number, out: Out): string {
  const [right, wrong] = pair(i);
  const { sum } = ledger(i, out);
  return `<tr><th scope="row">Sum<small>before rounding</small></th><td></td>${cell(sum[right], "right")}${cell(sum[wrong], "wrong")}</tr>`;
}

export function verdict(i: number, out: Out): string {
  const topics = pair(i);
  const { answer, share, sum } = ledger(i, out);
  const next = argmax(sum.map((s, c) => (c === answer ? -Infinity : s)));
  return `The highest of the seven sums is <strong>${TOPICS[answer]}</strong> with ${signed(sum[answer])}, which is ${answer === topics[0] ? "correct" : "wrong"}. Its probability is ${Math.round(share * 100)}%. Next is ${TOPICS[next]} with ${signed(sum[next])}.`;
}

export function render(id: number): string {
  const i = indexOf(id);
  if (i < 0) throw new Error(`paper ${id} is not in the export`);
  const none: Out = new Set();
  const [right, wrong] = pair(i);
  return `<div class="gl-side"><div data-part="drawing">${drawing(i, none)}</div><p class="gl-key">${key(i)}</p></div>
<div class="gl-main"><table>
<thead><tr><th scope="col">Paper</th><th scope="col">Weight</th><th scope="col" class="gl-right">Adds to ${TOPICS[right]}</th><th scope="col" class="gl-wrong">Adds to ${TOPICS[wrong]}</th></tr></thead>
<tbody data-part="body">${body(i, none, false)}</tbody>
<tfoot data-part="foot">${foot(i, none)}</tfoot>
</table>
<p class="gl-verdict" data-part="verdict" aria-live="polite">${verdict(i, none)}</p></div>`;
}

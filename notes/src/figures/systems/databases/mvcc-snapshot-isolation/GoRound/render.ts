import { answers, arrows, explained, full, whos, type Who } from "./model.ts";

export const pct = (i: number): string => `${(((i + 0.5) / 6) * 100).toFixed(2)}%`;
const cap = (s: string): string => s[0].toUpperCase() + s.slice(1);

export function saysHtml(order: string, w: Who): string {
  const a = answers(order);
  if (w === "D") return "adds 40";
  if (w === "R") return `prints a total of ${a.report}`;
  return a.withdrawal < 150 ? `sees ${a.withdrawal}, takes 100 and the fee` : `sees ${a.withdrawal}, takes 100, no fee`;
}

export const endLabel = (end: string): string => `${cap(full[end.toUpperCase() as Who])}: ${end === end.toUpperCase() ? "first query" : "commit"}`;
export const placeText = (order: string, end: string): string => {
  const i = order.indexOf(end);
  return i ? `after ${endLabel(order[i - 1]).toLowerCase()}` : "first of the six";
};

const at: Record<Who, [number, number]> = { R: [130, 20], W: [204, 128], D: [56, 128] };
const mid: Record<string, [number, number, string]> = { RW: [180, 72, "start"], WD: [130, 121, "middle"], DR: [80, 72, "end"] };

export function graphHtml(order: string): string {
  const lines = arrows(order).map(({ from, to, missed }) => {
    const [x1, y1] = at[from], [x2, y2] = at[to];
    const len = Math.hypot(x2 - x1, y2 - y1), ux = (x2 - x1) / len, uy = (y2 - y1) / len;
    const gap = Math.abs(uy) < 0.1 ? 40 : 18;
    const ax = x1 + ux * gap, ay = y1 + uy * gap, bx = x2 - ux * gap, by = y2 - uy * gap;
    const head = `${bx},${by} ${bx - ux * 9 - uy * 5},${by - uy * 9 + ux * 5} ${bx - ux * 9 + uy * 5},${by - uy * 9 - ux * 5}`;
    const [mx, my, anchor] = mid[from + to] ?? mid[to + from];
    const c = missed ? "gr-missed" : "gr-seen";
    const f = (n: number) => n.toFixed(1);
    return `<line class="${c}" x1="${f(ax)}" y1="${f(ay)}" x2="${f(bx - ux * 6)}" y2="${f(by - uy * 6)}"/><polygon class="${c}" points="${head.replace(/-?\d+\.?\d*/g, (n) => f(+n))}"/><text class="${c}" x="${mx}" y="${my}" text-anchor="${anchor}">${missed ? "missed" : "seen by"}</text>`;
  });
  const names = whos.map((w) => `<text class="gr-node" x="${at[w][0]}" y="${at[w][1] + 4}" text-anchor="middle">${full[w]}</text>`);
  return `<svg viewBox="0 0 260 142" role="img" aria-label="${arrows(order).map((a) => `${full[a.from]} ${a.missed ? "missed" : "seen by"} ${full[a.to]}`).join(", ")}">${lines.join("")}${names.join("")}</svg>`;
}

export function verdictHtml(order: string): string {
  const e = explained(order);
  const { fails } = answers(order);
  const first = e ? `Equivalent serial order: <b>${e.map((w) => full[w]).join(", ")}</b>.` : `The dependencies form a cycle. <b>No serial order gives this result.</b>`;
  return `<p>${first}</p><p>At serializable, ${fails ? `PostgreSQL <b>fails the ${full[fails as Who]}</b>.` : "all three commit."}</p>`;
}

export function render(order: string): string {
  const rows = whos.map((w) => {
    const c = w.toLowerCase();
    const i = order.indexOf(w), j = order.indexOf(c);
    const end = (e: string, k: number) =>
      `<button type="button" role="slider" class="${e === w ? "gr-query" : "gr-commit"}" data-end="${e}" style="left:${pct(k)}" aria-label="${endLabel(e)}" aria-valuemin="1" aria-valuemax="6" aria-valuenow="${k + 1}" aria-valuetext="${placeText(order, e)}"><i></i></button>`;
    return `<div class="gr-row"><p><b>${cap(full[w])}</b> <span data-says="${w}">${saysHtml(order, w)}</span></p>
<div class="gr-track"><i class="gr-bar" data-bar="${w}" style="left:${pct(i)};right:calc(100% - ${pct(j)})"></i>${end(w, i)}${end(c, j)}</div></div>`;
  });
  return `
<p class="gr-key"><span><i class="gr-dot"></i>first query, takes the snapshot</span> <span><i class="gr-end"></i>commit</span></p>
<div class="gr-both">
<div class="gr-plot" data-part="plot">${rows.join("\n")}</div>
<div class="gr-side"><div data-part="graph">${graphHtml(order)}</div><div class="gr-verdict" data-part="verdict" aria-live="polite">${verdictHtml(order)}</div></div>
</div>`;
}

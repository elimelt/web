import { COMMIT, before, held, none, type Point } from "./model.ts";

const W = 300, H = 170, L = 30, R = 8, T = 10, B = 24;
const END = 210;
const px = (t: number) => L + (t / END) * (W - L - R);

function panel(k: 1 | 2, top: number, ticks: number[], done: boolean): string {
  const py = (v: number) => H - B - (v / top) * (H - T - B);
  const line = (ps: Point[]) => ps.map((p, i) => `${i ? "L" : "M"}${px(p[0]).toFixed(1)} ${py(p[k]).toFixed(1)}`).join("");
  const last = (done ? held : before).at(-1)!;
  const shown = done ? held : before;
  return `<svg viewBox="0 0 ${W} ${H}" aria-hidden="true">
${ticks.map((v) => `<line class="ic-grid" x1="${L}" x2="${W - R}" y1="${py(v)}" y2="${py(v)}"/><text x="${L - 6}" y="${py(v) + 4}" text-anchor="end">${v}</text>`).join("")}
<text x="${px(0)}" y="${H - 6}">0</text><text x="${px(COMMIT)}" y="${H - 6}" text-anchor="middle">150</text><text x="${px(END)}" y="${H - 6}" text-anchor="end">210 s</text>
<line class="ic-commit" x1="${px(COMMIT)}" x2="${px(COMMIT)}" y1="${T}" y2="${H - B}"/>
<path fill="none" class="ic-none" d="${line(done ? none : none.filter(([t]) => t < COMMIT))}"/>
<path fill="none" class="ic-held" d="${line(shown)}"/>
<circle class="ic-dot" cx="${px(last[0])}" cy="${py(last[k])}" r="3.5"/>
</svg>`;
}

export function panelsHtml(done: boolean): string {
  const at = (done ? held : before).at(-1)!;
  const other = none.at(-1)!;
  return `
<div><p>The table’s file <span><b>${at[1].toFixed(1)} MB</b>, against ${other[1].toFixed(1)}</span></p>${panel(1, 35, [0, 10, 20, 30], done)}</div>
<div><p>Pages read per lookup <span><b>${at[2].toFixed(0)}</b>, against ${other[2].toFixed(0)}</span></p>${panel(2, 35, [0, 10, 20, 30], done)}</div>`;
}

export const render = (done: boolean): string => `
<p class="ic-key"><span><i class="ic-held"></i>one transaction idle until second 150</span> <span><i class="ic-none"></i>no idle transaction</span></p>
<div class="ic-panels" data-part="panels">${panelsHtml(done)}</div>
<button type="button" data-part="commit" aria-pressed="${done}">Show the minute after the idle transaction ends</button>`;

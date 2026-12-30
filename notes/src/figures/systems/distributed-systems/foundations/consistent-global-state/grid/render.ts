import { SIZE, WAITS, bothDown, reachable, route, verdict, type Rules, type State } from "./model.ts";

interface Size { name: "wide" | "slim"; w: number; h: number; gx: number; gy: number; cell: number; tx: number; ty: number; step: number }
export const DRAWINGS: Size[] = [
  { name: "wide", w: 656, h: 268, gx: 78, gy: 10, cell: 54, tx: 372, ty: 66, step: 44 },
  { name: "slim", w: 352, h: 442, gx: 76, gy: 10, cell: 56, tx: 34, ty: 322, step: 48 },
];
export interface Choice { rules: Rules; at: State }
export const OPENING: Choice = { rules: [], at: [0, 0] };
const WHERE = ["up", "down", "patched", "up again"];
const mid = (z: Size, s: State): [number, number] => [z.gx + (s[1] + 0.5) * z.cell, z.gy + (SIZE - s[0] + 0.5) * z.cell];
const describe = (s: State): string => `A ${WHERE[s[0]]}, B ${WHERE[s[1]]}`;

/** One order of the six events as two life lines: server, event and place. */
function events(path: State[]): { p: number; k: number; i: number }[] {
  return path.slice(1).map((s, i) => (s[0] > path[i][0] ? { p: 0, k: s[0], i } : { p: 1, k: s[1], i }));
}

function lives(z: Size, c: Choice, path: State[] | null): string {
  const y = [z.ty, z.ty + 74];
  const right = z.tx + 6 * z.step;
  const out: string[] = [];
  const x = (i: number) => z.tx + (i + 0.5) * z.step;
  if (!path) return `<text class="rg-note" x="${z.tx - 14}" y="${z.ty + 30}">A waits for B, and B waits for A.</text><text class="rg-note" x="${z.tx - 14}" y="${z.ty + 50}">Neither can continue.</text>`;
  const ev = events(path);
  const at = (p: number, k: number) => x(ev.find((e) => e.p === p && e.k === k)!.i);
  const [from, to] = [Math.max(at(0, 1), at(1, 1)), Math.min(at(0, 3), at(1, 3))];
  if (from < to) out.push(`<rect class="rg-both" x="${from}" y="${y[0] - 9}" width="${to - from}" height="${y[1] - y[0] + 18}"/><text class="rg-on" x="${(from + to) / 2}" y="${y[0] - 32}">both down</text>`);
  for (const p of [0, 1]) {
    out.push(
      `<text class="rg-server" x="${z.tx - 14}" y="${y[p] + 5}">${"AB"[p]}</text><path class="rg-life" d="M${z.tx} ${y[p]}H${right}"/>`,
      `<rect class="rg-down" x="${at(p, 1)}" y="${y[p] - 7}" width="${at(p, 3) - at(p, 1)}" height="14"/>`,
    );
    // Above the upper line and below the lower one, clear of the messages.
    for (const [k, word] of [[1, "down"], [2, "patched"], [3, "up"]] as const) out.push(`<text class="rg-word" x="${at(p, k)}" y="${p ? y[p] + 26 : y[p] - 15}">${word}</text>`);
  }
  for (const w of WAITS.filter((w) => c.rules.includes(w.id))) {
    const [x1, x2] = [at(w.from[0], w.from[1]), at(w.to[0], w.to[1])];
    const [y1, y2] = w.from[0] ? [y[1] - 7, y[0] + 7] : [y[0] + 7, y[1] - 7];
    const d = Math.hypot(x2 - x1, y2 - y1);
    const [ux, uy] = [(x2 - x1) / d, (y2 - y1) / d];
    out.push(`<path class="rg-msg" d="M${x1} ${y1}L${(x2 - ux * 7).toFixed(1)} ${(y2 - uy * 7).toFixed(1)}"/><path class="rg-tip" d="M${x2} ${y2}L${(x2 - ux * 9 - uy * 4).toFixed(1)} ${(y2 - uy * 9 + ux * 4).toFixed(1)}L${(x2 - ux * 9 + uy * 4).toFixed(1)} ${(y2 - uy * 9 - ux * 4).toFixed(1)}Z"/>`);
  }
  const now = z.tx + (c.at[0] + c.at[1]) * z.step;
  out.push(`<path class="rg-now" d="M${now} ${y[0] - 14}V${y[1] + 14}"/>`);
  return out.join("");
}

export function drawing(z: Size, c: Choice): string {
  const path = route(c.rules, c.at);
  const out: string[] = [];
  for (let a = SIZE; a >= 0; a--) {
    for (let b = 0; b <= SIZE; b++) {
      const s: State = [a, b];
      const [x, y] = [z.gx + b * z.cell, z.gy + (SIZE - a) * z.cell];
      const ok = reachable(s, c.rules);
      const here = a === c.at[0] && b === c.at[1];
      const cls = ok ? (bothDown(s) ? "rg-both" : "rg-ok") : "rg-gone";
      out.push(`<rect class="rg-cell ${cls}" data-s="${a}${b}" x="${x + 1.5}" y="${y + 1.5}" width="${z.cell - 3}" height="${z.cell - 3}" rx="4"${ok ? ` role="button" tabindex="${here ? 0 : -1}" aria-pressed="${here}"` : ' role="img"'} aria-label="${describe(s)}${ok ? (bothDown(s) ? ": both down" : "") : ": ruled out"}"/>`);
      if (!ok) out.push(`<path class="rg-x" d="M${x + z.cell / 2 - 5} ${y + z.cell / 2 - 5}l10 10m0 -10l-10 10"/>`);
    }
  }
  for (let k = 0; k <= SIZE; k++) {
    const [x, y] = mid(z, [k, k]);
    out.push(`<text class="rg-row" x="${z.gx - 7}" y="${y + 4}">${WHERE[k]}</text><text class="rg-col" x="${x}" y="${z.gy + 4 * z.cell + 15}">${WHERE[k]}</text>`);
  }
  out.push(`<text class="rg-server" x="${z.gx - 76}" y="${z.gy + 2 * z.cell + 5}">A</text><text class="rg-server rg-mid" x="${z.gx + 2 * z.cell}" y="${z.gy + 4 * z.cell + 34}">B</text>`);
  if (path) {
    const pts = path.map((s) => mid(z, s));
    out.push(`<polyline class="rg-path" points="${pts.map((q) => q.join(",")).join(" ")}"/>`, ...pts.map(([x, y]) => `<circle class="rg-stop" cx="${x}" cy="${y}" r="3.5"/>`));
  }
  const [hx, hy] = mid(z, c.at);
  out.push(`<circle class="rg-here" cx="${hx}" cy="${hy}" r="8"/>`);
  return out.join("") + lives(z, c, path);
}

export function verdictHtml(c: Choice): string {
  const v = verdict(c.rules);
  if (v.word === "stuck") return "<b>Deadlock.</b> A comes back only after B is down, and B goes down only after A is back.";
  const orders = v.runs === 1 ? "Only one order is left, and it avoids this." : v.word === "certain" ? `It happens in all ${v.runs} possible orders.` : `It happens in ${v.through} of the ${v.runs} possible orders.`;
  return `Both down at once: <b>${v.word}</b>. ${orders}`;
}

export const label = "States of two servers, and one order in which their events can happen";

export function render(): string {
  const svgs = DRAWINGS.map((z) => `<svg class="rg-${z.name}" viewBox="0 0 ${z.w} ${z.h}" role="group" aria-label="${label}">${drawing(z, OPENING)}</svg>`).join("");
  const boxes = WAITS.map((w) => `<label><input type="checkbox" name="${w.id}" disabled> ${w.words}</label>`).join("");
  return `${svgs}<p class="rg-verdict" data-part="verdict" aria-live="polite">${verdictHtml(OPENING)}</p><div class="rg-rules">${boxes}</div>`;
}

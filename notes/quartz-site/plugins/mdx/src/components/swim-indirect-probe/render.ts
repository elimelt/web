// Markup for the SWIM figure. Everything is drawn from the network (link
// states and crashed members) and k, so the build renders the starting
// network with its simulated numbers and the client redraws the same parts.

import { esc, num } from "../../shared/format";
import { DEFAULT_K, LOSS, N, simulateDetection, simulateFalse, startNet, type Link, type Net } from "./model";

export interface State {
  net: Net;
  k: number;
}
export const initialState = (): State => ({ net: startNet(), k: DEFAULT_K });

export interface Results {
  direct: ReturnType<typeof simulateFalse>;
  indirect: ReturnType<typeof simulateFalse>;
  detect: ReturnType<typeof simulateDetection>;
}
export const derive = (s: State): Results => ({
  direct: simulateFalse(s.net, 0),
  indirect: simulateFalse(s.net, s.k),
  detect: simulateDetection(s.net),
});

const W = 360;
const H = 316;
const R = 104;
const pos = (i: number, r = R): [number, number] => {
  const a = -Math.PI / 2 + (2 * Math.PI * i) / N;
  return [W / 2 + r * Math.cos(a), H / 2 + r * Math.sin(a)];
};
const f1 = (x: number) => x.toFixed(1);
const name = (i: number) => `P${i + 1}`;
const WORD: Record<Link, string> = { ok: "working", lossy: `lossy (${LOSS.lossy * 100}% of messages lost)`, cut: "cut" };

export function ring(s: State, res: Results, live = false): string {
  const parts: string[] = [];
  const tab = live ? "0" : "-1";
  for (let i = 0; i < N; i++)
    for (let j = i + 1; j < N; j++) {
      const l = s.net.links[i][j];
      const [x1, y1] = pos(i);
      const [x2, y2] = pos(j);
      const dead = s.net.crashed[i] || s.net.crashed[j];
      parts.push(
        `<g class="swim-indirect-probe-link swim-indirect-probe-${l}${dead ? " swim-indirect-probe-faint" : ""}" data-i="${i}" data-j="${j}" tabindex="${tab}" role="button" ` +
          `aria-label="Link ${name(i)}–${name(j)}, ${WORD[l]}. Activate to change.">` +
          `<line class="swim-indirect-probe-hit" x1="${f1(x1)}" y1="${f1(y1)}" x2="${f1(x2)}" y2="${f1(y2)}"/>` +
          `<line class="swim-indirect-probe-wire" x1="${f1(x1)}" y1="${f1(y1)}" x2="${f1(x2)}" y2="${f1(y2)}"/></g>`,
      );
    }
  for (let i = 0; i < N; i++) {
    const [x, y] = pos(i);
    // Labels run outward from the ring: centred above and below, anchored at the sides.
    const cos = Math.cos(-Math.PI / 2 + (2 * Math.PI * i) / N);
    const anchor = cos > 0.3 ? "start" : cos < -0.3 ? "end" : "middle";
    const [lx, ly] = pos(i, anchor === "middle" ? R + 30 : R + 22);
    const crashed = s.net.crashed[i];
    const a = res.direct.member[i];
    const b = res.indirect.member[i];
    const label = crashed ? "crashed" : `${num(a, 1)} · ${num(b, 1)}`;
    parts.push(
      `<g class="swim-indirect-probe-node${crashed ? " swim-indirect-probe-crashed" : ""}" data-node="${i}" tabindex="${tab}" role="button" aria-pressed="${crashed}" ` +
        `aria-label="${name(i)}, ${crashed ? "crashed" : `falsely suspected ${num(a, 1)} times per 100 periods with direct pings only, ${num(b, 1)} with ping-req`}. Activate to ${crashed ? "restart" : "crash"} it.">` +
        `<circle cx="${f1(x)}" cy="${f1(y)}" r="16"/><text class="swim-indirect-probe-name" x="${f1(x)}" y="${f1(y + 4)}" text-anchor="middle">${name(i)}</text>` +
        `<text class="swim-indirect-probe-rate" x="${f1(lx)}" y="${f1(ly + 4)}" text-anchor="${anchor}">${label}</text></g>`,
    );
  }
  return `<svg class="swim-indirect-probe-svg" viewBox="0 0 ${W} ${H}" role="group" aria-label="${N} members on a ring with every link drawn">${parts.join("")}</svg>`;
}

function most(xs: number[], crashed: boolean[]): string {
  let best = -1;
  xs.forEach((x, i) => {
    if (!crashed[i] && (best < 0 || x > xs[best])) best = i;
  });
  return best < 0 || xs[best] === 0 ? "none" : `${name(best)}, ${num(xs[best], 1)}`;
}

export function table(s: State, res: Results, live = false): string {
  const opts = [1, 2, 3, 4].map((k) => `<option value="${k}"${k === s.k ? " selected" : ""}>${k}</option>`).join("");
  const det = res.detect ? `${num(res.detect.mean, 2)} / ${res.detect.p95}` : "no crash";
  return (
    `<table class="swim-indirect-probe-table"><thead><tr><th scope="col"><span class="swim-indirect-probe-sr">measure</span></th><th scope="col">direct only</th>` +
    `<th scope="col">ping-req, <label>k&nbsp;=&nbsp;<select name="k"${live ? "" : " disabled"}>${opts}</select></label></th></tr></thead><tbody>` +
    `<tr><th scope="row">False suspicions per 100 periods</th><td>${num(res.direct.group, 1)}</td><td>${num(res.indirect.group, 1)}</td></tr>` +
    `<tr><th scope="row">Most often suspected</th><td>${most(res.direct.member, s.net.crashed)}</td><td>${most(res.indirect.member, s.net.crashed)}</td></tr>` +
    `<tr><th scope="row">Periods to detect a crash, mean / 95th pct.</th><td>${det}</td><td>${det}</td></tr>` +
    `</tbody></table>`
  );
}

export function summary(s: State, res: Results): string {
  const live = s.net.crashed.filter((c) => !c).length;
  const cut = [];
  for (let i = 0; i < N; i++) for (let j = i + 1; j < N; j++) if (s.net.links[i][j] !== "ok" && !s.net.crashed[i] && !s.net.crashed[j]) cut.push(1);
  if (live < 2) return "Fewer than two live members: nobody probes.";
  if (!cut.length) return "Every link between live members works, so no probe of a live member fails, with or without ping-req.";
  const ratio = res.indirect.group > 0 ? res.direct.group / res.indirect.group : Infinity;
  return `Ping-req cuts false suspicions ${Number.isFinite(ratio) ? `by a factor of ${num(ratio, ratio >= 10 ? 0 : 1)}` : "to zero in this run"}. A crash is detected no later, because a crashed member answers no probe at all.`;
}

export function render(): string {
  const s = initialState();
  const res = derive(s);
  return [
    `<figure class="swim-indirect-probe">`,
    `<div class="swim-indirect-probe-body">`,
    `<div class="swim-indirect-probe-plot" data-part="ring">${ring(s, res)}</div>`,
    `<div class="swim-indirect-probe-side">`,
    `<div data-part="table">${table(s, res)}</div>`,
    `<p class="swim-indirect-probe-summary" data-part="summary" aria-live="polite">${esc(summary(s, res))}</p>`,
    `<p class="swim-indirect-probe-legend"><span class="swim-indirect-probe-key swim-indirect-probe-key-ok"></span>working <span class="swim-indirect-probe-key swim-indirect-probe-key-lossy"></span>lossy, ${LOSS.lossy * 100}% lost <span class="swim-indirect-probe-key swim-indirect-probe-key-cut"></span>cut</p>`,
    `<button type="button" name="reset" disabled>Repair every link</button>`,
    `</div></div>`,
    `<figcaption>A simulation of ${N} members over 3,000 protocol periods, with every member probing a random member each period. Clicking a link makes it lossy, then cuts it, then repairs it; clicking a member crashes or restarts it. ` +
      `Beside each member: how often it is falsely suspected per 100 periods, with direct pings only · with ping-req. False suspicions assume crashed members were already removed; detection times start from the crash.</figcaption>`,
    `</figure>`,
  ].join("");
}

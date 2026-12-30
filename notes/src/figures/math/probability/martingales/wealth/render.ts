// Markup: a hundred paths of wealth on a logarithmic scale, in orange once one
// has reached 20, where it ends.

import { count } from "#lib/format.ts";
import { RUNS } from "../walk.ts";
import { FIXED, LIMIT, SHARES, AT, START, paths } from "./model.ts";

const WIDE = 800;
const TALL = 300;
/** Powers of ten at the bottom and the top. */
const LOW = -2.2;
const HIGH = 1.6;
/** From 1 to 10,000 sales. */
const x = (n: number) => Math.round((Math.log10(n) / 4) * WIDE);
export const y = (log: number) => Math.round(((HIGH - log) / (HIGH - LOW)) * TALL);

export interface View {
  going: string;
  done: string;
  dots: string;
  stopped: string;
  reach: string;
  half: string;
  fixed: string;
}

const percent = (v: number): string => (v > 0.999 ? "over 99.9%" : `${(v * 100).toFixed(1)}%`);

export function view(share: number): View {
  const s = SHARES.find((o) => o.share === share) ?? SHARES[0];
  let going = "";
  let done = "";
  let dots = "";
  let stopped = 0;
  for (const p of paths(share)) {
    // The first bet is even, so every path is at 1 after one sale.
    let d = `M0 ${y(0)}`;
    let at = y(0);
    let from = 0;
    p.points.forEach((v, i) => {
      const to = x(AT[i]);
      d += `l${to - from} ${y(v) - at}`;
      from = to;
      at = y(v);
    });
    if (p.stop) {
      stopped++;
      done += `${d}L${x(p.stop)} ${y(Math.log10(LIMIT))}`;
      dots += `M${x(p.stop)} ${y(Math.log10(LIMIT))}h0`;
    } else going += d;
  }
  return {
    going,
    done,
    dots,
    stopped: `${stopped}`,
    reach: percent(s.reach),
    half: s.half ? `${count(s.half)} sales` : "never",
    fixed: percent(s.fixed),
  };
}

export function render(): string {
  const v = view(START);
  const choice = SHARES.map((s) => `<label><input type="radio" name="share" value="${s.share}"${s.share === START ? " checked" : ""} disabled><span>${s.name}</span></label>`).join("");
  const line = (log: number, words: string, name = "") => `<span class="mw-tick ${name}" style="top:${((y(log) / TALL) * 100).toFixed(1)}%">${words}</span>`;
  return `<fieldset class="mw-choice"><legend>Share of sales from A</legend>${choice}</fieldset>
<div class="mw-plot" role="img" aria-label="Wealth of ${RUNS} simulated experiments against the number of sales, both on logarithmic scales. A path ends when it reaches ${LIMIT}"><svg viewBox="0 0 ${WIDE} ${TALL}" preserveAspectRatio="none" aria-hidden="true"><path class="mw-grid" d="M${x(10)} 0V${TALL}M${x(100)} 0V${TALL}M${x(1000)} 0V${TALL}M0 ${y(0)}H${WIDE}M0 ${y(-1)}H${WIDE}M0 ${y(-2)}H${WIDE}"/><path class="mw-going" data-part="going" d="${v.going}"/><path class="mw-done" data-part="done" d="${v.done}"/><path class="mw-limit" d="M0 ${y(Math.log10(LIMIT))}H${WIDE}"/><path class="mw-dots" data-part="dots" d="${v.dots}"/></svg>${line(Math.log10(LIMIT), `wealth ${LIMIT}`, "top")}${line(0, "1")}${line(-1, "1/10")}${line(-2, "1/100")}</div>
<div class="mw-axis" aria-hidden="true">${["1", "10", "100 sales", "1,000", "10,000"].map((t, i) => `<span style="left:${i * 25}%">${t}</span>`).join("")}</div>
<dl><div><dt>of these ${RUNS} reached ${LIMIT}</dt><dd data-part="stopped">${v.stopped}</dd></div><div><dt>exact chance of that</dt><dd data-part="reach">${v.reach}</dd></div><div><dt>half are there by</dt><dd data-part="half">${v.half}</dd></div><div><dt>one test at ${count(FIXED)} sales finds a difference in</dt><dd data-part="fixed">${v.fixed}</dd></div></dl>`;
}

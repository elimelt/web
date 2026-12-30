// The opening trace, drawn from a run of the game's own model: PAY25 with no
// numbers on anything, the last ACK lost and the timer run out.

import { config, play, reading, start, type Move, type State } from "../game/model.ts";

const TEXT = [..."PAY25"];
const C = config(1);
export const LINE: Move[] = ["frame", "ack", "frame", "lose ack", "timer", "frame"];

/** The states from the moment `2` is on the wire. */
export function run(): State[] {
  let s = start(C);
  for (let i = 0; i < 3; i++) s = play(play(s, "frame", C), "ack", C);
  const states = [s];
  for (const m of LINE) states.push((s = play(s, m, C)));
  return states;
}

export const text = (s: State): string => reading(s).map((r) => TEXT[r.frame]).join("");

const L = 92, R = 262, SLOPE = 26, STEP = 38;

export function render(): string {
  const out: string[] = [];
  const states = run();
  let y = 34;
  const arrow = (cls: string, x1: number, x2: number, label: string, lost = false) => {
    const to = lost ? x1 + (x2 - x1) * 0.55 : x2;
    const y2 = y + (lost ? SLOPE * 0.55 : SLOPE);
    out.push(`<path class="${cls}" d="M${x1} ${y}L${to} ${y2}"/>`);
    if (!lost) {
      const turn = (Math.atan2(y2 - y, to - x1) * 180) / Math.PI;
      out.push(`<path class="${cls}-fill" transform="translate(${to} ${y2}) rotate(${turn.toFixed(1)})" d="M0 0L-9 -4.5L-9 4.5z"/>`);
    }
    if (lost) out.push(`<path class="at-x" d="M${to - 5} ${y2 - 5}l10 10m0 -10l-10 10"/>`);
    const side = lost ? 0.27 : 0.5;
    out.push(`<text class="at-on" x="${x1 + (x2 - x1) * side}" y="${y + SLOPE * side - 6}">${label}</text>`);
    y = y2;
  };
  const left = (s: string, dy = 4) => out.push(`<text class="at-left" x="${L - 10}" y="${y + dy}">${s}</text>`);
  const right = (s: string, last = "") => out.push(`<text class="at-right" x="${R + 12}" y="${y + 4}">${s}${last && `<tspan class="at-bad">${last}</tspan>`}</text>`);

  let sending = TEXT[states[0].base];
  left(`sends ${sending}`);
  LINE.forEach((m, i) => {
    const s = states[i + 1];
    if (m === "frame") {
      arrow("at-frame", L, R, sending);
      const t = text(s);
      if (s.broken) right(t.slice(0, -1), t.at(-1));
      else right(t);
      y += 6;
    } else if (m === "ack") {
      arrow("at-ack", R, L, "ACK");
      y += 6;
      sending = TEXT[s.base];
      left(`sends ${sending}`);
    } else if (m === "lose ack") {
      arrow("at-ack", R, L, "ACK", true);
      y += STEP;
    } else {
      left("timer runs out,", -11);
      left(`sends ${sending} again`);
    }
  });
  const h = y + 14;
  return `<svg viewBox="0 0 350 ${h}" role="img" aria-label="The sender sends 2, and an ACK comes back. It sends 5, the receiver has PAY25, and the ACK is lost. The sender’s timer runs out, and it sends 5 again. The receiver now has PAY255.">
<text class="at-head" x="${L}" y="14" text-anchor="middle">Sender</text><text class="at-head" x="${R}" y="14" text-anchor="middle">Receiver</text>
<path class="at-axis" d="M${L} 22V${h}M${R} 22V${h}"/>
${out.join("\n")}
</svg>`;
}

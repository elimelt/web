// Markup for the two pictures of the same 48 packets: one box round all of
// them, or a box round each response. A box is a line that is kept in order.

import { EACH, NAMES, RESPONSES, RTT, fates, name, tally, wire, type Fate, type Lines, type Order } from "./model.ts";

export interface State {
  order: Order;
  lost: number;
}

export const START: State = { order: "mixed", lost: 7 };

const TITLES: Record<Lines, string> = {
  tcp: "HTTP/2 over TCP <span>one ordered line</span>",
  quic: "HTTP/3 over QUIC <span>one ordered line per response</span>",
};
const SAYS: Record<Fate, string> = { used: "delivered", held: "arrived, waiting", lost: "lost", coming: "on its way" };

export const label = (s: State, i: number): string => `${name(wire(s.order)[i])}, packet ${i + 1} of ${RESPONSES * EACH} sent`;

/** The packets of block b: the wire cut in eights, or one response. */
function block(lines: Lines, s: State, b: number) {
  const packets = wire(s.order);
  return lines === "tcp" ? packets.slice(b * EACH, (b + 1) * EACH) : packets.filter((p) => p.response === b);
}

export function blocksHtml(lines: Lines, s: State): string {
  const f = fates(lines, s.order, s.lost);
  return Array.from({ length: RESPONSES }, (_, b) => {
    const cells = block(lines, s, b)
      .map((p) => {
        const face = `class="lp-cell lp-${f[p.i]}" data-i="${p.i}"`;
        // The upper picture is the control; the lower one repeats it for a pointer.
        if (lines === "quic") return `<span ${face} title="${name(p)}: ${SAYS[f[p.i]]}">${name(p)}</span>`;
        const on = p.i === s.lost;
        return `<span ${face} role="radio" aria-checked="${on}" tabindex="${on ? 0 : -1}" aria-label="${label(s, p.i)}" title="${name(p)}: ${SAYS[f[p.i]]}">${name(p)}</span>`;
      })
      .join("");
    return `<span class="lp-block">${cells}</span>`;
  }).join("");
}

export function list(names: number[]): string {
  const n = names.map((r) => NAMES[r]);
  return n.length < 2 ? n.join("") : `${n.slice(0, -1).join(", ")} and ${n[n.length - 1]}`;
}

export function scoreHtml(lines: Lines, s: State): string {
  const t = tally(lines, s.order, s.lost);
  if (!t.held) return "Nothing that arrived has to wait.";
  const who = t.waiting.length === RESPONSES ? "from all six responses" : `from ${t.waiting.length === 1 ? "response" : "responses"} ${list(t.waiting)}`;
  // Under QUIC a waiting response misses the lost packet, so none is ever complete.
  const n = t.complete.length;
  const whole = lines === "quic" || t.waiting.length < 2 ? "" : n ? ` ${list(t.complete)} ${n === 1 ? "has" : "have"} arrived complete.` : " None of them is complete.";
  return `<b>${t.held}</b> of ${t.arrived} arrived packets wait, ${who}.${whole}`;
}

const panel = (lines: Lines, s: State): string => `<div class="lp-panel lp-${lines}">
<p class="lp-title">${TITLES[lines]}</p>
<div class="lp-blocks" data-part="${lines}"${lines === "tcp" ? ' role="radiogroup" aria-label="The lost packet"' : ' aria-hidden="true"'}>${blocksHtml(lines, s)}</div>
<p class="lp-score" data-part="${lines}-score" aria-live="polite">${scoreHtml(lines, s)}</p>
</div>`;

export function render(s: State = START): string {
  return `<div class="lp-top"><span class="lp-key"><i class="lp-used"></i>delivered</span><span class="lp-key"><i class="lp-held"></i>arrived, waiting</span><span class="lp-key"><i class="lp-lost"></i>lost</span><span class="lp-key"><i class="lp-coming"></i>on its way</span></div>
${panel("tcp", s)}
${panel("quic", s)}
<div class="lp-foot" role="group" aria-label="Order the server sends in"><span>The server sends the responses</span> <button type="button" name="mixed" aria-pressed="${s.order === "mixed"}" disabled>mixed together</button> <button type="button" name="turn" aria-pressed="${s.order === "turn"}" disabled>one at a time</button></div>
<p class="lp-note">Simulated, for a ${RTT} ms round trip and a sender already at its full 4.8 Mbit/s, at the moment before the second copy arrives.</p>`;
}

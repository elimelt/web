import { SMALL } from "../link/cases.ts";
import { bytes, hue, ms, plotHtml } from "../link/render.ts";
import { FLUID, QUANTA, run, TOTAL, type Result } from "./model.ts";

export const turnsHtml = (r: Result): string => r.turns.map((t) => `<span class="${t.sent.length ? "qu-sent" : "qu-none"}" style="--hue:${hue(t.flow)}"></span>`).join("");

export function sayHtml(r: Result): string {
  const d = r.late > 0 ? `D's packet is ${ms(r.late)} late.` : `<span class="fl-good">D's packet isn't late.</span>`;
  const turns = r.empty ? `${r.turns.length} turns, ${r.empty} of which send nothing.` : `${r.turns.length} turns, each of which sends at least one packet.`;
  return `${d} ${turns}`;
}

export function render(): string {
  const at = QUANTA.indexOf(3000);
  const r = run(QUANTA[at], false);
  return `${plotHtml({ ps: SMALL, f: FLUID, out: r.out, total: TOTAL, wireName: "Wire, by turns", about: "D", fluidName: "Fluid link: D's one packet, 100 bytes, arrives at 1.2 ms" })}
<div class="qu-turns" data-part="turns" aria-hidden="true">${turnsHtml(r)}</div>
<p class="fl-say" data-part="say" aria-live="polite">${sayHtml(r)}</p>
<label class="fl-row"><span>Quantum <output data-part="size">${bytes(r.quantum)}</output> bytes</span><input type="range" name="quantum" min="0" max="${QUANTA.length - 1}" step="1" value="${at}" aria-valuetext="${bytes(r.quantum)} bytes" disabled></label>
<label class="fl-row qu-new"><input type="checkbox" name="first" disabled> serve new flows first</label>`;
}

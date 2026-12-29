import { ABC } from "../link/cases.ts";
import { bytes, hue, ms, name, plotHtml } from "../link/render.ts";
import { FLOWS, FLUID, left, send, TOTAL, TURNS, type Result } from "./model.ts";

export const YOURS = "Wire, in your order";
export const IN_TURN = "Wire, one packet from each queue in turn";

export function sayHtml(r: Result): string {
  const sent = r.out.filter((t) => t !== undefined).length;
  const worst = r.late.toSorted((a, b) => r.out[b.id]! - FLUID.finish[b.id] - (r.out[a.id]! - FLUID.finish[a.id]))[0];
  if (sent === ABC.length) {
    if (!worst) return `<span class="fl-good">Each packet is out by the time the fluid link ends it.</span> Of the 4,200 possible orders, 4 manage that.`;
    return `${r.late.length} of ${ABC.length} packets are late, ${name(worst)} by ${ms(r.out[worst.id]! - FLUID.finish[worst.id])}.`;
  }
  if (worst) return `${name(worst)} is ${ms(r.out[worst.id]! - FLUID.finish[worst.id])} late.`;
  if (r.doomed.length) return `Too late for ${name(r.doomed[0])}: it can't be out by ${ms(FLUID.finish[r.doomed[0].id])} any more.`;
  return `${sent} sent, none late.`;
}

export function queuesHtml(picks: string, live: boolean): string {
  const all = picks.length === ABC.length;
  return FLOWS.map((f) => {
    const waiting = all ? ABC.filter((p) => p.flow === f) : left(picks, f);
    return `<button type="button" data-flow="${f}" style="--hue:${hue(f)}"${live && waiting.length ? "" : " disabled"}><b>${f}</b> ${waiting.length ? `${waiting.length} × ${bytes(waiting[0].size)} bytes` : "empty"}</button>`;
  }).join("");
}

export function render(): string {
  const r = send(TURNS);
  return `${plotHtml({ ps: ABC, f: FLUID, out: r.out, total: TOTAL, wireName: IN_TURN, fluidName: "Fluid link, 8 Mb/s: a packet is through at the coloured right edge of its strip" })}
<p class="fl-say" data-part="say" aria-live="polite">${sayHtml(r)}</p>
<div class="fl-row bh-queues"><span>Send from</span><span class="bh-buttons" data-part="queues">${queuesHtml(TURNS, false)}</span><button type="button" name="back" class="bh-back" disabled>take one back</button></div>`;
}

// Markup of the lifelines. Three holders on top, the event or events they
// hold below, on one time scale. A thin line runs from the release that
// brought each end down to the event it ended.

import { LAST, STORY, WHO, WIDTH, at, run, type Ending, type Obj, type Result, type State, type Who } from "./model.ts";

export const LABEL: Record<Who, string> = { A: "A’s handle", K: "driver’s pointer", B: "B’s handle" };
const NAME: Record<Who, string> = { A: "Program A", K: "The driver", B: "Program B" };
const pct = (t: number) => `${((Math.min(t, WIDTH) / WIDTH) * 100).toFixed(2)}%`;
const place = (from: number, to: number) => `left:${pct(from)};width:${pct(Math.min(to, WIDTH) - from)}`;
const row = (cls: string, label: string, plot: string) => `<div class="ol-row ${cls}"><span class="ol-label">${label}</span><div class="ol-plot">${plot}</div></div>`;

/** What a screen reader hears for one end of a bar. */
export function gripText(who: Who, part: "from" | "to", step: number): string {
  if (part === "to" && step >= LAST) return "still held";
  return `step ${step}`;
}

function holder(who: Who, s: State, r: Result): string {
  const [a, b] = s.spans[who];
  const from = at(who, a);
  const to = at(who, b);
  const obj = r.holds[who];
  const cls = ["ol-bar", who === "K" ? "ol-pointer" : "", obj === null ? "ol-none" : `ol-o${obj + 1}`, who === "K" && !s.counted ? "ol-raw" : "", to === Infinity ? "ol-open" : ""].filter(Boolean).join(" ");
  const end = Math.min(to, WIDTH);
  const stale = who === "K" && r.stale !== null ? `<u style="left:${(((r.stale - from) / (end - from)) * 100).toFixed(2)}%"><span>freed</span></u>` : "";
  const grip = (part: "from" | "to", step: number) =>
    `<i class="ol-grip ol-${part}" data-end="${part}" role="slider" aria-label="${LABEL[who]}, ${part === "from" ? "taken" : "released"}" aria-valuemin="0" aria-valuemax="${LAST}" aria-valuenow="${step}" aria-valuetext="${gripText(who, part, step)}"></i>`;
  return `<div class="${cls}" data-bar="${who}" style="${place(from, to)}">${stale}${grip("from", a)}${grip("to", b)}</div>`;
}

const ROW: Record<Who, number> = { A: 0, K: 1, B: 2 };
const drop = (e: Ending, i: number, cls: string) => `<s class="${cls}" style="left:${pct(e.at)};--from:${ROW[e.by]};--to:${i}"></s>`;

function endLabel(e: Ending, words: string, cls: string): string {
  const x = (e.at / WIDTH) * 100;
  // Beside its line, on the side with room.
  return x > 50 ? `<em class="${cls}" style="right:calc(${(100 - x).toFixed(2)}% + 5px)">${words}</em>` : `<em class="${cls}" style="left:calc(${x.toFixed(2)}% + 5px)">${words}</em>`;
}

function object(o: Obj | undefined, i: number): string {
  if (!o) return `<div class="ol-object ol-absent">${row("ol-band", "second event", '<em class="ol-blank">not created</em>')}</div>`;
  const named = o.segments.filter((g) => g.named);
  const nameEnd = named.length ? named[named.length - 1].to : o.from;
  const end = o.segments[o.segments.length - 1].to;
  const digits = (key: "handles" | "refs") =>
    o.segments.map((g) => (Math.min(g.to, WIDTH) - g.from >= 2 ? `<b style="${place(g.from, g.to)}">${g[key]}</b>` : "")).join("");
  const both = o.nameGone && o.freed && o.nameGone.at === o.freed.at;
  const labels = both
    ? endLabel(o.freed!, "name and memory removed", "ol-below")
    : (o.nameGone ? endLabel(o.nameGone, "name removed", "ol-above") : "") + (o.freed ? endLabel(o.freed, "memory freed", "ol-below") : "");
  const band = `<div class="ol-named" style="${place(o.from, nameEnd)}"><span>Ready</span></div>${end > nameEnd ? `<div class="ol-nameless" style="${place(nameEnd, end)}"></div>` : ""}${labels}`;
  return `<div class="ol-object ol-o${i + 1}">${row("ol-band", `${i ? "second" : "first"} event`, band)}
${row("ol-count", "handle count", digits("handles"))}
${row("ol-count", "reference count", digits("refs"))}</div>`;
}

export function plotHtml(s: State): string {
  const r = run(s);
  const drops = r.objects
    .flatMap((o, i) => [o.nameGone && o.nameGone.at !== o.freed?.at ? drop(o.nameGone, i, "ol-d-name") : "", o.freed ? drop(o.freed, i, "ol-d-free") : ""])
    .join("");
  return `${WHO.map((w) => row("ol-track", LABEL[w], holder(w, s, r))).join("")}
<div class="ol-drops" aria-hidden="true">${drops}</div>${object(r.objects[0], 0)}${object(r.objects[1], 1)}`;
}

export function statusText(s: State): string {
  const r = run(s);
  const o = r.objects[0];
  const [first, second] = o.handles[0] === "A" ? (["A", "B"] as Who[]) : (["B", "A"] as Who[]);
  const out: string[] = [];
  out.push(
    r.objects.length === 2
      ? `${NAME[second]} creates “Ready” after the first event has lost its name, and gets a second event.`
      : `${NAME[second]} creates “Ready” while the name exists, and gets the same event as program ${first}.`,
  );
  if (s.permanent) out.push("The event is permanent, so closing the last handle removes neither its name nor its memory.");
  else {
    const n = o.nameGone;
    const f = o.freed;
    if (!n) out.push("A handle stays open, so the name remains.");
    else if (f && f.at === n.at) out.push(`${NAME[n.by]}’s close removes the name of the first event and frees its memory.`);
    else out.push(`${NAME[n.by]}’s close removes the name of the first event; ${f ? `${NAME[f.by].toLowerCase()}’s release frees its memory` : "its memory is never freed, because the driver never releases its reference"}.`);
  }
  if (r.holds.K === null) out.push("The driver’s call used a handle that wasn’t open, and returned no pointer.");
  else if (r.stale !== null) out.push("The driver is still using the event after it was freed.");
  return out.join(" ");
}

export function render(): string {
  return `<div class="ol-lines" data-part="plot">${plotHtml(STORY)}</div>
<div class="ol-options"><label><input type="checkbox" name="counted" checked disabled> the driver takes a reference</label><label><input type="checkbox" name="permanent" disabled> the event is permanent</label></div>
<p class="ol-status" data-part="status" aria-live="polite">${statusText(STORY)}</p>
<p class="ol-key">Time runs to the right. The figure is a model of the documented rules; nothing was run on Windows.</p>`;
}

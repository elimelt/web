// Markup for the machine: what the processor did, what is in memory against
// what the running programs use, and the controls. The opening state is
// recorded (opening.json, checked by the test).

import { esc } from "#lib/format.ts";
import type { Policy } from "./model.ts";
import opening from "./opening.json" with { type: "json" };
import { share, type Stretch, type View } from "./session.ts";

/** Pages across the full width of the two bars, in every state. */
const WIDE = 700;
const FRAMES = 256;

export const POLICIES: { value: Policy; label: string; note: string }[] = [
  { value: "lru", label: "unused for longest (LRU)", note: "LRU" },
  { value: "fifo", label: "loaded first (FIFO)", note: "FIFO" },
  { value: "oracle", label: "needed last (uses future references)", note: "future" },
];

function stretchHtml(s: Stretch): string {
  const step = 100 / s.work.length;
  const d = s.work.map((w, i) => `V${100 - w}H${((i + 1) * step).toFixed(0)}`).join("");
  return `<li><svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true"><path d="M0 100${d}V100Z"/></svg><b>${s.running}</b><span class="lm-share"><span class="lm-sr">programs: processor working </span>${share(s)}%</span>${s.note ? `<i>${esc(s.note)}</i>` : ""}</li>`;
}

export const chartHtml = (v: View): string => v.stretches.map(stretchHtml).join("");

function bar(v: View, key: "held" | "need"): string {
  let left = WIDE;
  return v.jobs
    .map((j) => {
      const wide = Math.min(j[key], left);
      left -= wide;
      return wide > 0 ? `<i class="lm-${j.name}" style="width:${((100 * wide) / WIDE).toFixed(2)}%"></i>` : "";
    })
    .join("");
}

export function barsHtml(v: View): string {
  const edge = `<u style="left:${((100 * FRAMES) / WIDE).toFixed(2)}%"></u>`;
  const sum = (key: "held" | "need") => v.jobs.reduce((a, j) => a + j[key], 0);
  return `<p><b>${sum("held")}</b> pages in memory</p><div class="lm-bar">${bar(v, "held")}${edge}</div>
<p><b>${sum("need")}</b> pages used by the running programs, each in its last 50,000 references</p><div class="lm-bar">${bar(v, "need")}${edge}</div>
<span class="lm-edge" style="left:${((100 * FRAMES) / WIDE).toFixed(2)}%">memory ends here</span>`;
}

export function statusHtml(v: View): string {
  const last = v.stretches.at(-1)!;
  return `${last.running} ${last.running === 1 ? "program is" : "programs are"} running, and the processor works ${share(last)}% of the time.`;
}

export function render(): string {
  const v = opening as View;
  const programs = v.jobs
    .map((j, i) => `<button type="button" name="program" value="${i}" class="lm-${j.name}" aria-pressed="${j.running}" disabled>${j.name}</button>`)
    .join("");
  const policies = POLICIES.map((p) => `<label><input type="radio" name="policy" value="${p.value}"${p.value === v.policy ? " checked" : ""} disabled>${p.label}</label>`).join("");
  return `<div class="lm-chart"><p>Share of the time the processor works</p><ol data-part="chart">${chartHtml(v)}</ol><p class="lm-axis">programs running in each stretch of time</p></div>
<div class="lm-memory" data-part="bars">${barsHtml(v)}</div>
<div class="lm-programs" role="group" aria-label="Programs, pressed when running">${programs}</div>
<div class="lm-controls"><div><button type="button" name="in" disabled>Add a program</button><button type="button" name="out" disabled>Remove a program</button><label><input type="checkbox" name="fast" disabled>a disk twice as fast</label></div>
<fieldset><legend>When memory is full, evict the page</legend>${policies}</fieldset></div>
<p class="lm-sr" data-part="status" aria-live="polite">${statusHtml(v)}</p>`;
}

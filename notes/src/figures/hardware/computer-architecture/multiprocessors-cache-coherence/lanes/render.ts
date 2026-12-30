// Markup of the lanes: one per core, time to the right. The band is the
// permission a core holds, thin for reading and thick for writing. A red
// line between the lanes is an access that has to leave its core.

import { parse, run, type State, type Trace } from "./model.ts";

export const OPENING = "0l0s1l1s0l0s1l1s@4";

/** "0l0s-1l!@4" is a trace, "!" for no E, and the beat to explain. */
export function opened(state: string): { trace: Trace; withE: boolean; beat: number } {
  const [text, at] = state.split("@");
  return { ...parse(text!), beat: at ? Number(at) - 1 : 0 };
}

const cell = (trace: Trace, steps: ReturnType<typeof run>, core: 0 | 1, i: number, live: boolean): string => {
  const a = trace[i];
  const mine = a?.core === core;
  const waits = mine && steps[i]!.wait !== ".";
  const label = `Core ${core}, beat ${i + 1}: ${mine ? `${a.op}, ${waits ? "waits" : "no wait"}` : "nothing"}. Press to change.`;
  return `<button type="button" class="ln-op${waits ? " ln-waits" : ""}${mine ? "" : " ln-none"}" data-core="${core}" data-beat="${i}" aria-label="${label}"${live ? "" : " disabled"}>${mine ? a.op : "·"}</button>`;
};

const band = (state: State): string => `<span class="ln-band ln-${state}">${state === "I" ? "" : `<b>${state}</b>`}</span>`;

export function lanesHtml(trace: Trace, withE: boolean, beat: number, live: boolean): string {
  const steps = run(trace, withE);
  let now: [State, State] = ["I", "I"];
  const cols = trace.map((a, i) => {
    const s = steps[i];
    now = s?.states ?? now;
    // The line starts at the core that waits. It ends at the other core if that one has to give something up, else halfway, at the home.
    const wire = s && s.wait !== "." ? `<i class="ln-wire ln-from${a!.core}${s.other ? " ln-through" : ""}"></i>` : "";
    return `<div class="ln-col${i === beat ? " ln-at" : ""}" data-col="${i}">${cell(trace, steps, 0, i, live)}${band(now[0])}<span class="ln-gap">${wire}</span>${band(now[1])}${cell(trace, steps, 1, i, live)}</div>`;
  });
  return cols.join("");
}

export function sayHtml(trace: Trace, withE: boolean, beat: number): string {
  const steps = run(trace, withE);
  const all = steps.filter(Boolean);
  const waits = all.filter((s) => s!.wait !== ".").length;
  const count = all.length ? `<b>${waits} of ${all.length}</b> accesses wait.` : "No accesses yet.";
  const s = steps[beat];
  return `<p class="ln-count">${count}</p><p class="ln-why">${s ? `<b>Beat ${beat + 1}.</b> ${s.why}` : `<b>Beat ${beat + 1}.</b> Nothing happens.`}</p>`;
}

export function render(start = OPENING): string {
  const { trace, withE, beat } = opened(start);
  return `<p class="ln-name">core 0</p>
<div class="ln-grid" data-part="grid">${lanesHtml(trace, withE, beat, false)}</div>
<p class="ln-name">core 1</p>
<div class="ln-foot"><div data-part="say" aria-live="polite">${sayHtml(trace, withE, beat)}</div>
<label class="ln-e"><input type="checkbox" name="withE"${withE ? " checked" : ""} disabled> E: a sole reader may write</label></div>
<p class="ln-key"><span class="ln-band ln-S"></span> may read <span class="ln-band ln-E"></span><span class="ln-band ln-M"></span> may write <i class="ln-wire"></i> leaves the core and waits. Press a word or a dot to change the access.</p>`;
}

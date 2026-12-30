import { END, NAMES, TOTAL, at, percent, runs, size, type Kind, type Run } from "./model.ts";

export const OPENS = "plain 1.2";
const X = (t: number) => ((100 * t) / END).toFixed(2);
const Y = (mb: number) => (100 - (100 * mb) / TOTAL).toFixed(2);

const line = (v: number[]) => v.map((mb, i) => `${i ? "L" : "M"}${X(i / 10)} ${Y(mb)}`).join("");
/** The two lines go on level once the copy is over. */
export function paths(run: Run) {
  const said = line(run.said) + `L100 ${Y(run.said[run.said.length - 1])}`;
  const disk = line(run.disk) + `L100 ${Y(run.disk[run.disk.length - 1])}`;
  const back = [...run.disk].reverse().map((mb, i) => `L${X((run.disk.length - 1 - i) / 10)} ${Y(mb)}`).join("");
  return { said, disk, gap: `${line(run.said)}${back}Z` };
}

export function plotHtml(kind: Kind): string {
  const p = paths(runs[kind]);
  const plain = paths(runs.plain);
  const ghost = kind === "plain" ? "" : `<path class="ghost" d="${plain.said}"/><path class="ghost" d="${plain.disk}"/>`;
  return `<path class="gap" d="${p.gap}"/>${ghost}<path class="said" d="${p.said}"/><path class="disk" d="${p.disk}"/>`;
}

export function endsHtml(kind: Kind): string {
  const r = runs[kind];
  const end = (cls: string, x: number, words: string) => `<span class="end ${cls}" style="--x:${X(x)}">${words}</span>`;
  if (r.safe - r.done < 0.6) return end("disk", r.safe, `both done, ${r.safe.toFixed(0)} s`);
  const program = `program done, ${r.done.toFixed(0)} s`;
  // No room for two labels: one label, in two colours.
  if (r.safe - r.done < 9) return end("disk", r.safe, `<span class="said">${program}</span>, disk ${r.safe.toFixed(0)} s`);
  return end("said", r.done, program) + end("disk", r.safe, `disk done, ${r.safe.toFixed(0)} s`);
}

export function barsHtml(kind: Kind, t: number): string {
  const m = at(runs[kind], t);
  const bar = (cls: string, name: string, mb: number) =>
    `<div class="bar ${cls}"><span class="name">${name}</span><span class="track"><i style="width:${((100 * mb) / TOTAL).toFixed(2)}%"></i></span><span class="pct">${percent(mb)}%</span></div>`;
  return bar("said", "the program has written", m.said) + bar("disk", "the disk has", m.disk);
}

export function sayHtml(kind: Kind, t: number): string {
  const m = at(runs[kind], t);
  const when = `After ${t.toFixed(1)} s, `;
  if (m.gap < 1) return m.said >= TOTAL ? `${when}everything is on the disk.` : `${when}nothing is waiting.`;
  return `${when}<strong>${size(m.gap)}</strong> ${m.said >= TOTAL ? "of the finished copy " : ""}exists only in memory.`;
}

export function render(): string {
  const kind: Kind = "plain", t = 1.2;
  const radios = (Object.keys(NAMES) as Kind[])
    .map((k) => `<label><input type="radio" name="lag-run" value="${k}"${k === kind ? " checked" : ""} disabled>${NAMES[k]}</label>`)
    .join("");
  const ticks = [0, 5, 10, 15, 20, 25, 30].map((s) => `<span style="--x:${X(s)}">${s}${s === 30 ? " s" : ""}</span>`).join("");
  return `<fieldset><legend>Copying a 4 GB file</legend>${radios}</fieldset>
<div class="bars" data-part="bars">${barsHtml(kind, t)}</div>
<div class="plot" data-part="plot" style="--at:${X(t)}">
<svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true" data-part="lines">${plotHtml(kind)}</svg>
<span class="cursor" aria-hidden="true"></span>
<span class="label said">written by the program</span><span class="label disk">on the disk</span><span class="label ghost">Linux as it comes</span>
<div class="ends" data-part="ends">${endsHtml(kind)}</div>
</div>
<input type="range" data-part="time" min="0" max="${END}" step="0.1" value="${t}" aria-label="Seconds since the copy began" disabled>
<div class="ticks" aria-hidden="true">${ticks}</div>
<p class="say" data-part="say" aria-live="polite">${sayHtml(kind, t)}</p>`;
}

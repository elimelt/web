import { esc } from "#lib/format.ts";
import { LOG, named, SENSORS, verdict, WAYS, type State } from "./model.ts";

const SAYS = { full: "", other: "not its full name", empty: "no name", none: "" } as const;

function cell(s: State, i: number): string {
  const v = verdict(s.sensor, i);
  const said = LOG[s.sensor][i];
  const text = v === "none" ? "no line" : v === "empty" ? "<b>?</b>" : `<code>${esc(said!)}</code>`;
  const tail = v === "full" ? '<svg class="tick" viewBox="0 0 12 10" role="img" aria-label="the full name"><path d="M1.5 5.5 4.5 8.5 10.5 1.5"/></svg>' : SAYS[v] ? `<small>${SAYS[v]}</small>` : "";
  return `<span class="${v}">${text}${tail}</span>`;
}

export function render(s: State, off = false): string {
  const dis = off ? " disabled" : "";
  const at = SENSORS.find((x) => x.id === s.sensor)!;
  const tabs = SENSORS.map((x) => `<button type="button" data-sensor="${x.id}" aria-pressed="${x.id === s.sensor}"${dis}>${x.tab}</button>`).join("");
  const rows = WAYS.map(
    (w, i) =>
      `<tr${w.id === s.lit ? ' class="lit"' : ""}><td><code>${esc(w.code)}</code>${w.note ? `<small>${w.note}</small>` : ""}</td><td>${cell(s, i)}</td></tr>`,
  ).join("");
  return `<div class="tabs" role="group" aria-label="Sensor on"><span>Sensor on</span>${tabs}</div>
<p class="about">${at.about}</p>
<table><thead><tr><th scope="col">The program</th><th scope="col">The log</th></tr></thead><tbody>${rows}</tbody></table>
<p class="sum" role="status"><b>${named(s.sensor)} of 8</b> opens logged with the file's full name.</p>`;
}

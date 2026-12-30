import { esc } from "#lib/format.ts";
import { LOG, named, SENSORS, surprises, verdict, WAYS, type State } from "./model.ts";

const SAYS = { full: "", other: "not its full name", empty: "no name", none: "" } as const;

function cell(s: State, i: number, off: boolean, odd: boolean): string {
  if (!s.shown) {
    const miss = s.misses.includes(i);
    return `<button type="button" data-way="${i}" aria-pressed="${miss}" aria-label="${esc(WAYS[i].code)}: expect a miss">${miss ? "a miss" : "the name"}</button>`;
  }
  const v = verdict(s.sensor, i);
  const said = LOG[s.sensor][i];
  const text = v === "none" ? "no line" : v === "empty" ? "<b>?</b>" : `<code>${esc(said!)}</code>`;
  const tail = v === "full" ? '<svg class="tick" viewBox="0 0 12 10" role="img" aria-label="the full name"><path d="M1.5 5.5 4.5 8.5 10.5 1.5"/></svg>' : SAYS[v] ? `<small>${SAYS[v]}</small>` : "";
  return `<span class="${v}">${text}${tail}</span>${odd ? "<em>unexpected</em>" : ""}`;
}

export function render(s: State, off = false): string {
  const dis = off ? " disabled" : "";
  const odd = surprises(s);
  const at = SENSORS.find((x) => x.id === s.sensor)!;
  const n = named(s.sensor);
  const tabs = SENSORS.map((x) => `<button type="button" data-sensor="${x.id}" aria-pressed="${x.id === s.sensor}"${dis}>${x.tab}</button>`).join("");
  const rows = WAYS.map(
    (w, i) =>
      `<tr${w.id === s.lit ? ' class="lit"' : ""}><td><code>${esc(w.code)}</code>${w.note ? `<small>${w.note}</small>` : ""}</td><td>${cell(s, i, off, odd.includes(i))}</td></tr>`,
  ).join("");
  const right = odd.length === 0 ? " You expected exactly this." : ` ${odd.length} ${odd.length === 1 ? "row was" : "rows were"} not as you expected.`;
  const foot = s.shown
    ? `<p class="sum" role="status"><b>${n} of 8</b> opens logged with the file's full name.${s.guessed ? right : ""}</p>`
    : `<p class="ask"><span>Press the opens it will miss or misname.</span> <button type="button" data-show>Show its log</button></p>`;
  return `<div class="tabs" role="group" aria-label="Sensor on"><span>Sensor on</span>${tabs}</div>
<p class="about">${at.about}</p>
<table><thead><tr><th scope="col">The program</th><th scope="col">${s.shown ? "The log" : "You expect"}</th></tr></thead><tbody>${rows}</tbody></table>
${foot}`;
}

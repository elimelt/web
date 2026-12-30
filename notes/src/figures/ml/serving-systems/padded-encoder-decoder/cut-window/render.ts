// Markup of the window: the bar to scale, the two margins, and the transcript.

import { count, esc } from "#lib/format.ts";
import { FIRST, STOPS, WINDOW, data, keptPositions, pieces, ranOn, sound, split, transcript, type State } from "./model.ts";

const pct = (n: number): string => `${((100 * n) / WINDOW).toFixed(3)}%`;

export function barHtml(s: State): string {
  return pieces(s)
    .map((p) => {
      const n = p.to - p.from;
      const label = p.kind === "cut" ? `<b>${count(n)} positions cut</b>` : "";
      return `<i class="cw-${p.kind}" style="left:${pct(p.from)};width:${pct(n)}">${label}</i>`;
    })
    .join("");
}

export function barLabel(s: State): string {
  const n = sound(data.clips[s.clip]);
  return s.whole ? `The whole window: ${n} positions of sound, ${WINDOW - n} of padding.` : `${n} positions of sound, ${s.after} of padding kept after it, ${s.end} kept at the end of the window, the rest cut.`;
}

export function textHtml(s: State): string {
  const { first, again } = split(transcript(s));
  return `${esc(first)}${again ? ` <em>${esc(again)}</em>` : ""}`;
}

export function countHtml(s: State): string {
  const { times } = split(transcript(s));
  const own = times > 1 ? `Written ${times} times, of which the first few show. ` : "Written once. ";
  const n = ranOn(s);
  return `<span>${own}</span><span><b>${count(keptPositions(s))}</b> positions encoded</span><span>${s.whole ? "Uncut" : "With this cut"}, <b class="${n ? "cw-bad" : ""}">${n}</b> of ${data.sentences} sentences ran on</span>`;
}

const choice = (group: string, value: string, label: string, on: boolean): string =>
  `<label><input type="radio" name="cw-${group}" value="${value}"${on ? " checked" : ""} disabled><span>${label}</span></label>`;

export function render(s: State = FIRST): string {
  const clips = data.clips.map((c, i) => choice("clip", String(i), `${c.seconds.toFixed(1)} s`, i === s.clip)).join("");
  const stops = (group: string, value: number) => STOPS.map((n) => choice(group, String(n), String(n), n === value)).join("");
  const ticks = [0, 5, 10, 15, 20, 25, 30].map((t) => `<span style="left:${pct(t * 50)}">${t}${t === 30 ? " s" : ""}</span>`).join("");
  return `<fieldset class="cw-row"><legend>Recording</legend>${clips}</fieldset>
<div class="cw-bar" data-part="bar" role="img" aria-label="${barLabel(s)}">${barHtml(s)}</div>
<div class="cw-ticks" aria-hidden="true">${ticks}</div>
<div class="cw-margins">
<fieldset class="cw-row"><legend>Padding to keep right after the sound</legend>${stops("after", s.after)}</fieldset>
<fieldset class="cw-row cw-right"><legend>and at the end of the window</legend>${stops("end", s.end)}</fieldset>
</div>
<p class="cw-text" data-part="text" aria-live="polite">${textHtml(s)}</p>
<p class="cw-count" data-part="count">${countHtml(s)}</p>`;
}

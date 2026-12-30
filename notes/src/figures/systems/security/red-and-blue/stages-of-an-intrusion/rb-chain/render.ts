import { esc } from "#lib/format.ts";
import { at, DELAYS, run, says, STEPS, type Fate, type State } from "./model.ts";

const ALL = at("told");
const pc = (d: number) => `${((d / ALL) * 100).toFixed(2)}%`;
const seg = (cls: string, from: number, to: number, words: string, days = true) =>
  to > from ? `<span class="${cls}" style="left:${pc(from)};width:${pc(to - from)}">${to - from >= 30 ? `<b>${words}</b>${days ? `<small>${to - from} days</small>` : ""}` : ""}</span>` : "";
const DELAY = ["the same day", "after a week", "after a month", "never"];

function strip(s: State): string {
  const o = run(s);
  const [entry, noticed] = [at("entry"), at("noticed")];
  let bars: string;
  if (!o.entered) {
    bars = seg("open", 0, o.shut!, "unpatched") + seg("safe", o.shut!, ALL, "patched", false);
  } else {
    const out = entry + o.inside;
    bars = seg("open", 0, entry, "unpatched") + seg("in", entry, out, "access");
    bars += out < noticed ? seg("safe", out, ALL, `ended ${77 - o.inside} days earlier`, false) : seg("known", noticed, ALL, "not public");
    if (o.inside === 0) bars += `<i class="nick" style="left:${pc(entry)}"></i>`;
  }
  const ends = [
    ["", 0, "Mar 7", "patch"],
    ["mid", entry, "May 13", o.entered ? "entry" : "no entry"],
    ["mid", noticed, "Jul 29", "detected"],
    ["end", ALL, "Sep 7", "public"],
  ]
    .filter(([, d]) => o.entered && o.inside === 77 ? true : d !== noticed && d !== ALL)
    .map(([c, d, date, what]) => `<span class="${c}" style="left:${pc(d as number)}"><b>${date}</b><small>${what}</small></span>`)
    .join("");
  return `<div class="line" aria-hidden="true"><div class="early"><span style="left:${pc(at("found"))}">Mar 10: portal tested for the flaw</span><span style="left:${pc(at("scan"))}">Mar 15: company’s scan ${s.on.includes("scan") ? "finds it" : "misses it"}</span></div><div class="bar">${bars}</div><div class="ends">${ends}</div></div>`;
}

const FATE: Record<Fate, string> = { as: "", stopped: "stopped", never: "not reached", less: "reduced", short: "shortened" };

export function render(s: State, off = false): string {
  const dis = off ? " disabled" : "";
  const o = run(s);
  const w = says(s);
  const rows = STEPS.map((x, i) => {
    const on = s.on.includes(x.id);
    const f = o.fates[i];
    const unheard = on && x.kind === "rings" && o.ignored;
    const tag = unheard ? "no response" : FATE[f];
    return `<li class="step ${f}${unheard ? " unheard" : ""}"><div class="what"><b>${x.name}</b><small>${x.when}</small>${tag ? `<em>${tag}</em>` : ""}</div>
<div class="facts"><div class="pair"><p><small>condition</small>${esc(x.needed)}</p><p><small>evidence</small>${esc(x.left)}</p></div>${on ? `<p class="basis">${esc(x.basis)}</p>` : ""}</div>
<div class="own"><button type="button" class="sw" data-id="${x.id}" aria-pressed="${on}"${dis}><small>${on ? "control added" : "missing control"}</small>${esc(x.control)}</button></div></li>`;
  }).join("");
  const heard = STEPS.some((x) => x.kind === "rings" && s.on.includes(x.id));
  const delays = DELAYS.map((d, i) => `<button type="button" class="opt" data-delay="${i}" aria-pressed="${d === s.delay}"${dis}>${DELAY[i]}</button>`).join("");
  return `<div class="top">${strip(s)}<p class="says" role="status">${w.head}</p></div>
<p class="more">${w.tail}</p>
<div class="act" role="group" aria-label="Time until somebody responds to an alert or a scan finding"><span>${heard ? "Response to the alert or finding" : "Response, once a scan or alert is added"}</span>${delays}</div>
<ol class="steps">${rows}</ol>`;
}

import { esc } from "#lib/format.ts";
import { account, BEHIND, clock, field, FOLLOW, groups, LINES, ROWS, shared, shown, SOURCES, time, value, type Group, type Line, type State } from "./model.ts";

const FROM = 18.3 * 3600;
const TO = 22.05 * 3600;
const x = (t: number): string => (((t - FROM) / (TO - FROM)) * 1000).toFixed(1);
const HOURS = [19, 20, 21, 22];

/** Ticks of one log. In the proxy's lane a line is as tall as the logarithm of the bytes that went out. */
function ticks(lines: Line[], right: boolean): string {
  return lines
    .map((l) => {
      const h = l.source === "proxy" ? Math.min(20, 1 + 2.4 * Math.log10(Number(field(l, "up")))) : 16;
      return `M${x(time(l, right))} 22v-${h.toFixed(1)}`;
    })
    .join("");
}

function lane(source: string, s: State, found: Line[]): string {
  const mine = found.filter((l) => l.source === source);
  const all = LINES.filter((l) => l.source === source);
  const kept = account(s).filter((l) => l.source === source);
  const moved = s.right && source === "files";
  return `<div class="lane"><span><b>${source}</b> ${mine.length}</span>
<svg viewBox="0 0 1000 24" preserveAspectRatio="none" aria-hidden="true"><path class="hour" d="${HOURS.map((h) => `M${x(h * 3600)} 0v24`).join("")}"/>${value(s) === undefined ? "" : `<path class="rest" d="${ticks(all, s.right)}"/>`}<path class="found${moved ? " moved" : ""}" d="${ticks(mine, s.right)}"/></svg>${kept
    .map((l) => `<i style="left:calc(var(--name) + (100% - var(--name)) * ${(Number(x(time(l, s.right))) / 1000).toFixed(4)})"></i>`)
    .join("")}</div>`;
}

function row(l: Line, s: State, dis: string): string {
  const at = value(s);
  const kept = s.kept.includes(l.id);
  const t = clock(time(l, s.right));
  const text = l.fields
    .map(([k, v]) =>
      FOLLOW.has(k) && v !== "(unknown)"
        ? `<span class="f">${k}=<button type="button" data-follow="${esc(v)}"${v === at ? ' aria-current="true"' : ""}${dis}>${esc(v)}</button></span>`
        : `<span class="f">${k}=${esc(v)}</span>`,
    )
    .join(" ");
  return `<button type="button" class="keep" data-keep="${l.id}" aria-pressed="${kept}" aria-label="Keep the ${l.source} line at ${t}"${dis}></button><span class="when${s.right && l.source === "files" ? " moved" : ""}">${t}</span> <b>${l.source}</b> <span class="line">${text}</span>`;
}

function group(g: Group, s: State, dis: string): string {
  const [first, ...rest] = g.lines;
  if (rest.length < 2) return g.lines.map((l) => `<li>${row(l, s, dis)}</li>`).join("");
  const open = s.open.includes(first.id);
  const last = clock(time(rest[rest.length - 1], s.right));
  return `<li>${row(first, s, dis)}<button type="button" class="alike" data-open="${first.id}" aria-expanded="${open}"${dis}>${open ? "hide" : "and"} ${rest.length} similar lines, until ${last}</button></li>${open ? rest.map((l) => `<li class="in">${row(l, s, dis)}</li>`).join("") : ""}`;
}

export function render(s: State, off = false): string {
  const dis = off ? " disabled" : "";
  const found = shown(s);
  const list = groups(found, s.right);
  const cut = s.more ? list : list.slice(0, ROWS);
  const hidden = list.length - cut.length;
  const at = value(s);
  const steps = s.trail.map((v) => `<button type="button" data-follow="${esc(v)}"${v === at ? ' aria-current="true"' : ""}${dis}>${esc(v)}</button>`);
  const kept = account(s);
  return `<div class="top"><p class="trail"><button type="button" data-all${at === undefined ? ' aria-current="true"' : ""}${dis}>all lines</button>${steps.map((b) => `<span class="step"><span aria-hidden="true">›</span>${b}</span>`).join("")}</p>
<p class="count" role="status">${found.length} of ${LINES.length} lines</p></div>
<div class="lanes">${SOURCES.map((src) => lane(src, s, found)).join("")}<div class="hours" aria-hidden="true">${HOURS.map((h) => `<span style="left:${(Number(x(h * 3600)) / 10).toFixed(2)}%">${h}:00</span>`).join("")}</div></div>
<p class="scale">${at === undefined ? "Each tick is one line." : "Each tick is one line, gray if it doesn't contain the value."} In the proxy's row, height shows the bytes sent (log scale).${kept.length ? " Dots mark the kept lines." : ""}</p>
<label class="clock"><input type="checkbox" name="right"${s.right ? " checked" : ""}${dis}><span>Correct the file server's clock by ${Math.floor(BEHIND / 60)} min ${BEHIND % 60} s, the offset in ${shared.length} requests shared with the web log</span></label>
<p class="how">Press a value to show every line that contains it, or the ring before a line to add it to the kept lines.</p>
<ol class="rows">${cut.map((g) => group(g, s, dis)).join("")}</ol>
${hidden > 0 ? `<button type="button" class="more" data-more${dis}>Show ${hidden} more</button>` : ""}
<div class="kept"><h4>Kept lines${kept.length ? `, in time order` : ""}</h4>${
    kept.length
      ? `<ol class="rows">${kept.map((l) => `<li>${row(l, s, dis)}</li>`).join("")}</ol>`
      : `<p>None.</p>`
  }</div>`;
}

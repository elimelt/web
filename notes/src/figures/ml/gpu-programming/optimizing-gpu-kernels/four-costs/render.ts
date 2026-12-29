// Markup of the four costs figure: the case, the change, four times on one
// logarithmic scale, and what the change did to the longest.

import { esc } from "#lib/format.ts";
import { CASES, COSTS, HIGH, LOW, longest, place, time, times } from "./model.ts";

const short = (id: string): string => COSTS.find((c) => c.id === id)!.short;
const find = (id: string) => CASES.find((c) => c.id === id)!;

const radio = (name: string, value: string, label: string, on: boolean, off: boolean): string =>
  `<label class="kc-pick"><input type="radio" name="${name}" value="${value}"${on ? " checked" : ""}${off ? " disabled" : ""}><span>${esc(label)}</span></label>`;

export const casesHtml = (id: string, off: boolean): string => CASES.map((c) => radio("kc-case", c.id, c.label, c.id === id, off)).join("");

export function changesHtml(id: string, change: string, off: boolean): string {
  return [{ id: "as", label: "As written" }, ...find(id).changes].map((c) => radio("kc-change", c.id, c.label, c.id === change, off)).join("");
}

export function tracksHtml(id: string, change: string): string {
  const now = times(id, change);
  const was = times(id);
  const top = longest(now);
  const rows = COSTS.map((c) => {
    const [a, b] = [place(was[c.id]), place(now[c.id])];
    const moved = Math.abs(a - b) > 0.8;
    const trail = moved ? `<i class="kc-trail" style="left:${Math.min(a, b).toFixed(1)}%;width:${Math.abs(a - b).toFixed(1)}%"></i><i class="kc-was" style="left:${a.toFixed(1)}%"></i>` : "";
    // The number goes left of a dot that is far to the right, or that has its trail on the right.
    const left = b > 76 || (moved && a > b && b > 24);
    const place_ = left ? `right:${(100 - b).toFixed(1)}%` : `left:${b.toFixed(1)}%`;
    return `<div class="kc-row${c.id === top ? " kc-top" : ""}"><span class="kc-name">${c.label}</span><span class="kc-track">${trail}<i class="kc-dot" style="left:${b.toFixed(1)}%"></i><b class="kc-time${left ? " kc-left" : ""}" style="${place_}">${time(now[c.id])}${c.id === top ? "<em> longest</em>" : ""}</b></span></div>`;
  });
  return rows.join("");
}

export function verdictHtml(id: string, change: string): string {
  const now = times(id, change);
  const was = times(id);
  const [a, b] = [longest(was), longest(now)];
  const text = (t: typeof now, c: typeof a) => `${short(c)}, ${time(t[c])}`;
  if (change === "as") return `Longest: <b>${text(now, b)}</b>. Which change would you make?`;
  const why = esc(find(id).changes.find((c) => c.id === change)!.why);
  const same = a === b && time(was[a]) === time(now[b]);
  return `Longest: <b>${text(now, b)}</b>, ${same ? "as before" : `before: ${text(was, a)}`}. ${why}`;
}

function axis(): string {
  const names: Record<number, string> = { [-2]: "0.01 µs", 0: "1 µs", 2: "100 µs", 4: "10 ms" };
  const out = [];
  for (let e = LOW; e <= HIGH; e++) out.push(`<i style="left:${(((e - LOW) / (HIGH - LOW)) * 100).toFixed(2)}%"></i>`);
  for (const [e, name] of Object.entries(names)) out.push(`<span class="kc-tick kc-tick-${Number(e) === LOW ? "first" : Number(e) === HIGH ? "last" : "mid"}" style="left:${(((Number(e) - LOW) / (HIGH - LOW)) * 100).toFixed(2)}%">${name}</span>`);
  return `<div class="kc-axis" aria-hidden="true"><span class="kc-scale">${out.join("")}</span></div>`;
}

export function render(): string {
  const c = CASES[0];
  return `<fieldset class="kc-set"><legend>Kernel</legend><div class="kc-picks" data-part="cases">${casesHtml(c.id, true)}</div></fieldset>
<p class="kc-what" data-part="what">${esc(c.what)}</p>
<fieldset class="kc-set"><legend>Change</legend><div class="kc-picks" data-part="changes">${changesHtml(c.id, "as", true)}</div></fieldset>
<div class="kc-plot">${axis()}<div data-part="tracks">${tracksHtml(c.id, "as")}</div></div>
<p class="kc-verdict" data-part="verdict" aria-live="polite">${verdictHtml(c.id, "as")}</p>
<p class="kc-key">Time each resource alone would need on an H100, worked out from counts. Logarithmic scale.</p>`;
}

/** Every number in the figure, for reading without it. */
export function tableHtml(): string {
  const body = CASES.map((c) =>
    [{ id: "as", label: "as written" }, ...c.changes]
      .map((ch, i) => {
        const t = times(c.id, ch.id);
        const top = longest(t);
        const cells = COSTS.map((k) => `<td>${k.id === top ? `<b>${time(t[k.id])}</b>` : time(t[k.id])}</td>`).join("");
        return `<tr${i ? "" : ' class="kc-first"'}><th scope="row">${i ? "" : `${esc(c.label)}, `}${esc(ch.label)}</th>${cells}</tr>`;
      })
      .join(""),
  ).join("");
  return `<table><thead><tr><th scope="col">Kernel and change</th><th scope="col">HBM</th><th scope="col">Shared memory</th><th scope="col">Instructions</th><th scope="col">Launches</th></tr></thead><tbody>${body}</tbody></table>`;
}

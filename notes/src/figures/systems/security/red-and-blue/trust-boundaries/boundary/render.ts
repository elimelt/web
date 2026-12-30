import { CHECKS, GOALS, look, PARTS, REQUESTS, type Check, type CheckId, type Part, type Seen, type State, type Verdict } from "./model.ts";

const SAYS: Record<Verdict, string> = { stands: "stands", missing: "missing", void: "theirs to skip", yes: "says yes to them" };
const tick = '<path d="M2 7.5 5.5 11 12 3.5"/>';
const cross = '<path d="M3 3 11 11M11 3 3 11"/>';
const plus = '<path d="M7 2.5V11.5M2.5 7H11.5"/>';
const svg = (d: string) => `<svg viewBox="0 0 14 14" aria-hidden="true">${d}</svg>`;
const mark = (v: Verdict) => svg(v === "stands" ? tick : v === "missing" ? plus : cross);

function check(c: Check, v: Verdict, off: boolean): string {
  const inside = `${mark(v)}<div><span>${c.says}</span><small>${SAYS[v]}</small></div>`;
  return `<li class="${v}">${
    c.added
      ? `<button type="button" data-check="${c.id}" aria-pressed="${v !== "missing"}"${off ? " disabled" : ""}><div class="c">${inside}</div></button>`
      : `<div class="c">${inside}</div>`
  }</li>`;
}

function box(id: Part, s: State, seen: Seen, off: boolean): string {
  const name = PARTS.find((p) => p.id === id)!.name;
  const lost = s.lost.includes(id);
  const from = seen.through[id];
  const whose =
    id === "browser" ? "always theirs" : lost ? "theirs" : from ? `theirs, through the ${from === "laptop" ? "laptop" : "server"}` : "";
  const button =
    id === "browser"
      ? ""
      : `<button type="button" class="lose" data-lose="${id}" aria-pressed="${lost}" aria-label="${name}: ${lost ? "take it back from the intruder" : "let the intruder take it over"}"${off ? " disabled" : ""}>${lost ? "give back" : "take over"}</button>`;
  const checks = CHECKS.filter((c) => c.on === id).map((c) => check(c, seen.verdict[c.id], off)).join("");
  return `<section class="part ${id}${seen.theirs.includes(id) ? " theirs" : ""}"><header><b>${name}</b>${whose ? `<em>${whose}</em>` : ""}${button}</header>${checks ? `<ul>${checks}</ul>` : ""}${id === "laptop" ? lane("right", "deletes old lines", seen, "laptop", "log") : ""}</section>`;
}

/** An arrow with its label; red when what it carries gets the intruder something. */
function lane(dir: "down" | "up" | "right", label: string, seen: Seen, from: Part, to: Part, guard?: CheckId, forged = false): string {
  const bad = seen.open.some((i) => {
    const r = REQUESTS[i];
    return r.from === from && r.to === to && (!guard || r.guards.includes(guard));
  });
  const d = dir === "right" ? "M0 7H12M8 3 12 7 8 11" : dir === "down" ? "M7 0V28M3 23.5 7 28.5 11 23.5" : "M7 30V2M3 6.5 7 1.5 11 6.5";
  const size = dir === "right" ? "0 0 14 14" : "0 0 14 30";
  return `<span class="lane ${dir}${bad ? " bad" : ""}${forged ? " forged" : ""}"><svg viewBox="${size}" aria-hidden="true"><path d="${d}"/></svg><span>${label}</span></span>`;
}

export function results(seen: Seen): string {
  const n = GOALS.filter((g) => seen.can[g.id]).length;
  const rows = GOALS.map((g) => {
    const how = seen.can[g.id];
    return `<li class="${how ? "can" : "cannot"}"><b>${how ? "can" : "can’t"}</b><span>${g.says}${how ? `<small>${how}</small>` : ""}</span></li>`;
  }).join("");
  return `<p role="status">An intruder gets <b>${n === 0 ? "none" : n} of these 5</b></p><ul class="now">${rows}</ul>`;
}

export function render(s: State, off = false): string {
  const seen = look(s);
  const b = (id: Part) => box(id, s, seen, off);
  return `<div class="in"><div class="res">${results(seen)}</div>
<div class="map">
<div class="row two">${b("browser")}${b("pay")}</div>
<div class="row two lanes"><div>${lane("down", "book, look up", seen, "browser", "server", "nights")}${lane("down", "“paid”, not in the plan", seen, "browser", "server", "signed", true)}</div><div>${lane("down", "“paid”", seen, "pay", "server")}${lane("up", "charge, refund", seen, "server", "pay")}</div></div>
<div class="row">${b("server")}</div>
<div class="row three lanes"><div>${lane("up", "manage the site", seen, "laptop", "server")}</div><div>${lane("down", "log lines", seen, "server", "log")}</div><div>${lane("down", "bookings", seen, "server", "db")}</div></div>
<div class="row three">${b("laptop")}${b("log")}${b("db")}</div>
</div></div>`;
}

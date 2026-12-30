// Markup of the two networks: a drawing and four tables for each. A colour is
// one conversation, so the datagram tables have none.

import { FLOWS, HOSTS, LINKS, ROUTERS, added, count, dropped, follow, isRouter, parse, play, rerouted, route, stale, start, step, type Event, type Flow, type Net, type Node, type Router } from "./model.ts";

type P = [number, number];
const W = 360;
const H = 172;
const AT: Record<Node, P> = { A: [16, 24], B: [16, 148], R1: [84, 86], R2: [180, 24], R3: [180, 148], R4: [276, 86], C: [344, 24], D: [344, 148] };
const HALF: P = [21, 14];
const LANE: Record<Flow, number> = { AC: -6, BD: 0, AD: 6 };
export const NAME: Record<Flow, string> = { AC: "A–C", BD: "B–D", AD: "A–D" };

const n1 = (x: number): string => String(Math.round(x * 10) / 10);

/** The ends of a hop's line, `off` to the side of the middle; always the same side, whichever way it runs. */
function lane(a: Node, b: Node, off: number): [P, P] {
  const [[x1, y1], [x2, y2]] = [AT[a], AT[b]];
  const d = Math.hypot(x2 - x1, y2 - y1);
  const [ox, oy] = [(-(y2 - y1) / d) * off, ((x2 - x1) / d) * off];
  return [[x1 + ox, y1 + oy], [x2 + ox, y2 + oy]];
}

/** Where a line from a meets the box of router b. */
function edge(a: Node, b: Node): P {
  const [[x1, y1], [x2, y2]] = [AT[a], AT[b]];
  const t = Math.min((HALF[0] + 7) / Math.abs(x2 - x1 || 1e-9), (HALF[1] + 7) / Math.abs(y2 - y1 || 1e-9));
  return [x2 + (x1 - x2) * t, y2 + (y1 - y2) * t];
}

function drawing(net: Net, circuits: boolean): string {
  const trips = FLOWS.map((f) => ({ f, ...(circuits ? follow(net, f) : route(net, f)) }));
  const hops = trips.flatMap(({ f, through, stop }) => {
    const all = stop ? [...through, stop] : through;
    const labels = net.circuits.find((c) => c.flow === f)?.labels;
    return all.slice(1).map((to, i) => ({ f, from: all[i], to, tag: circuits ? String(labels?.[i] ?? "") : f[1], ends: to === stop }));
  });
  const cables = LINKS.map(([a, b]) => `<line class="st-cable" x1="${AT[a][0]}" y1="${AT[a][1]}" x2="${AT[b][0]}" y2="${AT[b][1]}"/>`).join("");
  const lines: string[] = [];
  const tags: string[] = [];
  const stops = new Map<string, P>();
  for (const h of hops) {
    const [p, q0] = lane(h.from, h.to, LANE[h.f]);
    const q: P = h.ends ? (([x, y]) => [x + q0[0] - AT[h.to][0], y + q0[1] - AT[h.to][1]])(edge(h.from, h.to) as P) as P : q0;
    lines.push(`<line class="st-${h.f}" x1="${n1(p[0])}" y1="${n1(p[1])}" x2="${n1(q[0])}" y2="${n1(q[1])}"/>`);
    if (h.ends) stops.set(`${h.from}${h.to}`, edge(h.from, h.to));
    if (!h.tag) continue;
    const here = hops.filter((o) => o.from === h.from && o.to === h.to);
    // Halfway along what is seen of the line, or side by side when several share it.
    const spread = here.length === 1 ? 0.5 : 0.35 + (0.3 * here.indexOf(h)) / (here.length - 1);
    const t = h.ends ? 0.24 + 0.52 * spread : spread;
    const [x, y] = [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t];
    const w = 7 + 6.6 * h.tag.length;
    tags.push(`<g class="st-tag"><rect class="st-${h.f}" x="${n1(x - w / 2)}" y="${n1(y - 7)}" width="${n1(w)}" height="14" rx="3"/><text x="${n1(x)}" y="${n1(y + 3.9)}">${h.tag}</text></g>`);
  }
  const marks = [...stops.values()].map(([x, y]) => `<path class="st-stop" d="M${n1(x - 6)} ${n1(y - 6)}l12 12m0 -12l-12 12"/>`).join("");
  const boxes = ROUTERS.map((r) => {
    const [x, y] = AT[r];
    const on = net.on.has(r);
    return `<g class="st-router${on ? "" : " st-off"}" data-router="${r}"><rect x="${x - HALF[0]}" y="${y - HALF[1]}" width="${2 * HALF[0]}" height="${2 * HALF[1]}" rx="4"/><text x="${x}" y="${y + 4.5}">${r}${on ? "" : " off"}</text></g>`;
  }).join("");
  const hosts = HOSTS.map((h) => `<circle class="st-host" cx="${AT[h][0]}" cy="${AT[h][1]}" r="13"/><text class="st-letter" x="${AT[h][0]}" y="${AT[h][1] + 4.5}">${h}</text>`).join("");
  const alt = trips.map(({ f, through, arrives, stop }) => (arrives ? `${NAME[f]} goes through ${through.filter(isRouter).join(", ")}` : `${NAME[f]} stops at ${stop}`)).join(". ");
  return `<svg class="st-svg" viewBox="0 0 ${W} ${H}" role="img" aria-label="${circuits ? "Circuits" : "Datagrams"}: ${alt}.">${cables}${lines.join("")}${tags.join("")}${boxes}${hosts}${marks}</svg>`;
}

const blank = (n: number): string => '<tr aria-hidden="true"><td colspan="2">&nbsp;</td></tr>'.repeat(Math.max(0, n));

/** `most` is the fullest this table gets, so that nothing below it moves. */
function table(r: Router, heads: [string, string], rows: string[], on: boolean, most: number): string {
  const body = rows.length ? rows.join("") + blank(most - rows.length) : `<tr><td colspan="2" class="st-none">${on ? "empty" : "off"}</td></tr>${blank(most - 1)}`;
  return `<table class="st-table${on ? "" : " st-dark"}"><caption>${r}</caption><thead><tr><th>${heads[0]}</th><th>${heads[1]}</th></tr></thead><tbody>${body}</tbody></table>`;
}

function datagramTables(before: Net, now: Net): string {
  return ROUTERS.map((r) => {
    const fresh = rerouted(before, now, r);
    const known = now.routes[r];
    const rows = now.on.has(r)
      ? HOSTS.map((h) => {
          const cls = fresh.includes(h) ? ' class="st-new"' : known.has(h) ? "" : ' class="st-none"';
          return `<tr${cls}><td>${h}</td><td>${known.get(h) ?? "no route"}</td></tr>`;
        })
      : [];
    return table(r, ["to", "via"], rows, now.on.has(r), HOSTS.length);
  }).join("");
}

function circuitTables(before: Net, now: Net): string {
  return ROUTERS.map((r) => {
    const fresh = added(before, now, r);
    const cut = stale(now, r);
    const rows = now.rows[r].map((x) => {
      const cls = [`st-of st-${x.flow}`, fresh.includes(x) ? "st-new" : "", cut.includes(x) ? "st-stale" : ""].filter(Boolean).join(" ");
      return `<tr class="${cls}"><td>${x.from} <b>${x.label}</b></td><td>${x.to} <b>${x.next}</b></td></tr>`;
    });
    return table(r, ["in", "out"], rows, now.on.has(r), FLOWS.length);
  }).join("");
}

const WORDS = ["None", "One", "Two", "All three"];
const list = (xs: string[]): string => (xs.length < 2 ? xs.join("") : `${xs.slice(0, -1).join(", ")} and ${xs.at(-1)}`);
const rowsOf = (n: number): string => `${n} row${n === 1 ? "" : "s"}`;
const gets = (n: number): string => `${WORDS[n]} of the conversations`.replace("All three of the conversations", "All three conversations").replace(/^(None|One)(.*)$/, "$1$2 gets through.").replace(/^(Two|All)(.*)$/, "$1$2 get through.");

/** What happened, in a sentence or two for each network. */
export function said(before: Net, now: Net, event?: Event): { datagrams: string; circuits: string } {
  const up = (trip: typeof follow): number => FLOWS.filter((f) => trip(now, f).arrives).length;
  const r = event?.slice(-2) as Router;
  let d = "";
  let c = "";
  if (event === "call") {
    const made = ROUTERS.reduce((s, x) => s + added(before, now, x).length, 0);
    d = "Datagrams need no setup.";
    c = made ? `Setting up wrote ${rowsOf(made)}.` : "No path was left for a new circuit.";
  } else if (event?.startsWith("off")) {
    const moved = ROUTERS.map((x) => [x, rerouted(before, now, x).length] as const).filter(([, n]) => n);
    const lost = ROUTERS.map((x) => [x, dropped(before, now, x).length] as const).filter(([, n]) => n);
    const tell = (xs: typeof moved, did: string): string => (xs.length ? `${list(xs.map(([x]) => x))} ${did} ${rowsOf(xs[0][1])}${xs.length > 1 ? " each" : ""}.` : "");
    d = `${tell(moved, "changed")} ${tell(lost, "dropped")}`.trim() || "No table had to change.";
    c = before.rows[r].length ? `${r} lost ${rowsOf(before.rows[r].length)}. No other row changed.` : `${r} held no rows.`;
  } else if (event) {
    d = `${r} started empty and has ${rowsOf(now.routes[r].size)} again.`;
    c = `${r} started empty and stays empty.`;
  }
  return { datagrams: `${gets(up(route))} ${d}`.trim(), circuits: `${gets(up(follow))} ${c}`.trim() };
}

export interface View {
  before: Net;
  now: Net;
  event?: Event;
}

/** The view after a script such as "off R2, on R2". */
export function view(script: string): View {
  const events = parse(script);
  const event = events.pop();
  const before = play(events.join(", "));
  return { before, now: event ? step(before, event) : before, event };
}

/** The parts that change, by name. */
export function parts({ before, now, event }: View): Record<string, string> {
  const says = said(before, now, event);
  const n = count(now);
  const useless = ROUTERS.reduce((s, r) => s + stale(now, r).length, 0);
  return {
    "datagram-net": drawing(now, false),
    "datagram-say": says.datagrams,
    "datagram-count": rowsOf(n.routes),
    "datagram-tables": datagramTables(before, now),
    "circuit-net": drawing(now, true),
    "circuit-say": says.circuits,
    "circuit-count": rowsOf(n.rows) + (useless ? `, ${useless} of broken circuits` : ""),
    "circuit-tables": circuitTables(before, now),
  };
}

export const broken = (net: Net): boolean => FLOWS.some((f) => !follow(net, f).arrives);

/** The state the text describes first: R2 has restarted. */
export const OPENING = "off R2, on R2";

export function render(): string {
  const v = view(OPENING);
  const p = parts(v);
  const slot = (name: string, tag = "div", cls = ""): string => `<${tag} data-part="${name}"${cls ? ` class="${cls}"` : ""}>${p[name]}</${tag}>`;
  const net = (kind: string, title: string, carries: string): string => `<section class="st-net"><h4 class="st-title">${title}: <span>${carries}</span></h4>${slot(`${kind}-net`)}${slot(`${kind}-say`, "p", "st-say")}</section>`;
  const tables = (kind: string, title: string): string => `<section class="st-tables"><h4 class="st-title">${title}: ${slot(`${kind}-count`, "span")}</h4>${slot(`${kind}-tables`, "div", "st-grid")}</section>`;
  const switches = ROUTERS.map((r) => `<button class="st-button" type="button" role="switch" data-switch="${r}" aria-checked="${v.now.on.has(r)}" aria-label="Router ${r}" disabled>${r} <span>${v.now.on.has(r) ? "on" : "off"}</span></button>`).join("");
  return `<div class="st-controls"><div class="st-switches">${switches}</div><button class="st-button" type="button" name="call" disabled>Set up broken circuits again</button></div>
<p class="st-key">${FLOWS.map((f) => `<span class="st-${f}"><i></i>${NAME[f]}</span>`).join("")}<span class="st-k-new">just written</span><s>broken circuit</s></p>
<div class="st-pair">
${net("datagram", "Datagrams", "packets carry the destination")}
${net("circuit", "Circuits", "packets carry a label")}
${tables("datagram", "Datagram tables")}
${tables("circuit", "Circuit tables")}
</div>
<p class="st-live" data-part="live" aria-live="polite"></p>`;
}

export { start };

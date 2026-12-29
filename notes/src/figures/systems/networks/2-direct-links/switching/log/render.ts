// Markup of the event log: the LAN with every switch's table inside its box,
// the events the reader can cause, and the log they leave.

import { esc } from "#lib/format.ts";
import { AT, CABLES, H, HOSTS, SPARE, SWITCHES, W, NUMBER, arrow, box, far, host, line, rim, seat, type End } from "../drawing.ts";
import { act, flying, play, tell, type Lan } from "./model.ts";

const SHOWN = 5;

export function drawing(lan: Lan): string {
  const used = new Set(lan.hops.flatMap(({ from }) => [from, far(from)]));
  const cables = CABLES.map(([a, b]) => (used.has(a) ? "" : line(AT[a], AT[b], SPARE.includes(a) && !lan.spare ? "lan-cable lan-absent" : "lan-cable"))).join("");
  const leads = HOSTS.map((h) => (used.has(lan.at[h]) ? "" : line(AT[lan.at[h]], seat(lan.at[h]), "lan-cable"))).join("");
  const seen = new Set<string>();
  const hops = lan.hops
    .map(({ from, knew }) => {
      const key = `${from}${knew}`;
      if (seen.has(key)) return "";
      seen.add(key);
      const to = far(from);
      const both = to && lan.hops.some((o) => o.from === to);
      return arrow(AT[from], to ? AT[to] : rim(from), knew ? "sl-knew" : "sl-flood", both ? 5 : 0);
    })
    .join("");
  const e = lan.log.at(-1)!;
  const first = lan.sender && !e.endless ? arrow(rim(lan.at[lan.sender]), AT[lan.at[lan.sender]], "sl-sent") : "";
  const ports = (Object.entries(NUMBER) as [End, [number, number]][]).map(([end, [x, y]]) => `<text class="lan-port" x="${x}" y="${y}">${end[2]}</text>`).join("");
  const stubs = (Object.keys(AT) as End[]).filter((end) => Number(end[2]) < 3 && !HOSTS.some((h) => lan.at[h] === end)).map((end) => line(AT[end], [AT[end][0], AT[end][1] + (end[0] === "2" ? -7 : 7)], "lan-stub")).join("");
  const boxes = SWITCHES.map((sw) => {
    const rows = HOSTS.filter((h) => lan.table[sw].has(h)).map((h) => `${h} on port ${lan.table[sw].get(h)}`);
    return box(sw, rows.length ? rows : ['<tspan class="lan-none">empty</tspan>']);
  }).join("");
  const hosts = HOSTS.map((h) => host(h, lan.at[h], e.got[h] ? (e.got[h] > 1 ? `×${e.got[h]}` : "got it") : "")).join("");
  const alt = SWITCHES.map((sw) => `S${sw}: ${HOSTS.filter((h) => lan.table[sw].has(h)).map((h) => `${h} on port ${lan.table[sw].get(h)}`).join(", ") || "empty"}`).join(". ");
  return `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Tables. ${alt}."><g>${cables}${leads}${stubs}${hops}${first}</g>${boxes}${ports}${hosts}<text class="sl-title" x="${W / 2}" y="${AT["1.4"][1] + 20}">${lan.spare ? "" : "spare cable"}</text></svg>`;
}

export function logHtml(lan: Lan): string {
  const from = Math.max(0, lan.log.length - SHOWN);
  return lan.log
    .slice(from)
    .map((e, i) => {
      const { what, said } = tell(e, flying(lan, e));
      return `<li value="${from + i + 1}"${from + i === lan.log.length - 1 ? ' class="sl-last"' : ""}><b>${esc(what)}</b> ${esc(said)}</li>`;
    })
    .join("");
}

const button = (name: string, label: string, say: string): string => `<button type="button" data-act="${name}" aria-label="${say}" disabled>${label}</button>`;
const row = (label: string, buttons: string): string => `<div class="sl-row"><span>${label}</span>${buttons}</div>`;

/** Rows of events a figure can offer. Each place in the note shows the ones it is about. */
export type Row = "wait" | "move" | "sign" | "spare";

export function controls(rows: Row[]): string {
  const send = HOSTS.map((src) => row(`${src} sends to`, HOSTS.filter((h) => h !== src).map((h) => button(`${src}>${h}`, h, `${src} sends to ${h}`)).join("") + button(`${src}>*`, "everyone", `${src} sends to everyone`))).join("");
  const more: Record<Row, string> = {
    sign: row("A, as C, to", button("AasC>B", "B", "A sends to B with C’s address as the source") + button("AasC>*", "everyone", "A sends to everyone with C’s address as the source")),
    move: row("C moves to", SWITCHES.map((sw) => button(`C@${sw}`, `S${sw}`, `C moves to S${sw}`)).join("")),
    spare: row("Spare cable", button("in", "in", "Plug the spare cable in") + button("out", "out", "Pull the spare cable out")),
    wait: "",
  };
  const last = (rows.includes("wait") ? button("wait", "wait five minutes", "Let five quiet minutes pass") : "") + button("again", "start again", "Go back to how this figure began");
  return send + rows.map((r) => more[r]).join("") + row("Or", last);
}

export interface Options {
  /** The events that have happened when the figure is first seen. */
  start: string;
  rows: Row[];
}

export function render({ start, rows }: Options): string {
  const lan = play(start);
  return `<div class="sl-lan"><div data-part="drawing">${drawing(lan)}</div>
<p class="sl-key"><span><i class="sl-k-sent"></i> from the sender</span> <span><i class="sl-k-knew"></i> the switch had the address</span> <span><i class="sl-k-flood"></i> it flooded</span></p></div>
<div class="sl-side">
<div class="sl-events">${controls(rows)}</div>
<ol class="sl-log" data-part="log">${logHtml(lan)}</ol>
<p class="sl-say" data-part="say" aria-live="polite"></p>
</div>`;
}

export { act, play };

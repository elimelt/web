// The console's markup. The build runs a starting script and draws the four
// neighbor tables and the transcript; the client redraws the same two parts
// after each line. No bus diagram: the frames read as a packet trace, the way
// tcpdump prints them, under the tables they change.

import { esc } from "#lib/format.ts";
import { dash, HOSTS, mac, Segment, type Entry, type Frame, type Host, type Note } from "./model.ts";

export const DEFAULT = "laptop ping printer";
export const EXAMPLES = [
  "laptop ping printer",
  "laptop ping far",
  "stranger reply 10.0.0.1 is-at stranger to laptop",
  "stranger reply 10.0.0.1 is-at stranger",
  "wait 40",
  "laptop forget",
];
const NAME: Record<Host, string> = { laptop: "laptop", printer: "printer", router: "router", stranger: "stranger" };

const secs = (ms: number) => (ms / 1000).toFixed(3);

// How long the entry has before its next change, in the host's own words.
function clock(seg: Segment, h: Host, e: Entry): string {
  const n = seg.nodes[h];
  const left = (ms: number) => `${Math.max(0, Math.ceil(ms / 1000))}s`;
  switch (e.state) {
    case "REACHABLE":
      return seg.ages ? `${left(e.confirmed + n.reach - seg.now)} left` : "";
    case "DELAY":
      return "probing soon";
    case "PROBE":
      return `probe ${e.probes}/3`;
    case "INCOMPLETE":
      return `try ${e.probes}/3`;
    case "STALE":
      return "stale";
    default:
      return "";
  }
}

function tableHtml(seg: Segment, h: Host): string {
  const rows = seg.table(h);
  const body = rows.length
    ? rows
        .map((e) => {
          const owner = seg.owner(e.ip);
          const wrong = e.mac != null && owner != null && e.mac !== mac(owner) && e.state !== "FAILED";
          return `<tr${wrong ? ' class="arp-wrong"' : ""}><td>${e.ip}</td><td>${e.mac ? dash(e.mac) : "\u2014"}</td><td><span class="arp-st arp-st-${e.state.toLowerCase()}">${e.state.toLowerCase()}</span></td><td class="arp-when">${clock(seg, h, e)}</td></tr>`;
        })
        .join("")
    : `<tr class="arp-empty"><td colspan="4">empty</td></tr>`;
  const ips = seg.nodes[h].ips.join(", ");
  return `<div class="arp-host${h === "stranger" ? " arp-is-stranger" : ""}"><p class="arp-who"><b>${NAME[h]}</b> <span>${esc(ips)}</span> <span class="arp-mac">${dash(mac(h))}</span></p><table><tbody>${body}</tbody></table></div>`;
}

export function tablesHtml(seg: Segment): string {
  return HOSTS.map((h) => tableHtml(seg, h)).join("");
}

// One line of the transcript for a frame, close to tcpdump's own phrasing.
function frameLine(f: Frame): string {
  const to = f.to === "all" ? "ff:ff:ff" : dash(mac(f.to));
  const kind = f.arp ? "arp" : "ip";
  return `<span class="arp-t">${secs(f.t)}</span> <span class="arp-l-${kind}">${esc(NAME[f.from])} \u2192 ${esc(to)}</span>  ${esc(f.text)}`;
}

export interface Line {
  kind: "cmd" | "frame" | "note" | "error";
  html: string;
}

export function logHtml(lines: Line[]): string {
  if (!lines.length) return `<p class="arp-hint">The tables are empty. Send the first frame.</p>`;
  return lines
    .slice(-60)
    .map((l) => `<p class="arp-l arp-l-${l.kind}">${l.kind === "cmd" ? "<span class=\"arp-prompt\">$</span> " : ""}${l.html}</p>`)
    .join("");
}

/** Runs one line on the segment and appends its transcript lines. */
export function exec(seg: Segment, lines: Line[], text: string): Frame[] {
  const start = seg.frames.length;
  const noteStart = seg.notes.length;
  const t0 = seg.now;
  lines.push({ kind: "cmd", html: esc(text.trim()) });
  const err = seg.command(text);
  if (err) {
    lines.push({ kind: "error", html: esc(err) });
    return [];
  }
  const frames = seg.frames.slice(start);
  for (const f of frames) lines.push({ kind: "frame", html: frameLine(f) });
  for (const n of seg.notes.slice(noteStart) as Note[]) lines.push({ kind: "note", html: `<span class="arp-t">${secs(n.t)}</span> ${esc(n.text)}` });
  if (!frames.length && seg.notes.length === noteStart) lines.push({ kind: "note", html: `<span class="arp-t">${secs(seg.now)}</span> no frames` });
  return frames;
}

export function start(script: string): { seg: Segment; lines: Line[] } {
  const seg = new Segment();
  const lines: Line[] = [];
  for (const cmd of script.split(/[;\n]/).map((s) => s.trim()).filter(Boolean)) exec(seg, lines, cmd);
  return { seg, lines };
}

export interface Props {
  script?: unknown;
}

export function render(props: Props = {}): string {
  const script = typeof props.script === "string" ? props.script : DEFAULT;
  const { seg, lines } = start(script);
  const chips = EXAMPLES.map((c) => `<button type="button" data-cmd="${esc(c)}" disabled>${esc(c)}</button>`).join("");
  return [
    `<div class="arp-console" data-script="${esc(script)}">`,
    `<div class="arp-tables" data-part="tables">${tablesHtml(seg)}</div>`,
    `<div class="arp-term">`,
    `<div class="arp-log" data-part="log" role="log" aria-live="polite">${logHtml(lines)}</div>`,
    `<form class="arp-form"><span class="arp-prompt" aria-hidden="true">$</span><input type="text" name="cmd" autocomplete="off" autocapitalize="off" spellcheck="false" aria-label="console command" placeholder="laptop ping printer" disabled><button type="submit" name="run" disabled>run</button><button type="button" name="reset" disabled>reset</button></form>`,
    `<div class="arp-chips"><span>try</span>${chips}</div>`,
    `</div>`,
    `</div>`,
  ].join("");
}

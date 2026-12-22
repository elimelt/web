// Markup for the ARP console. The build runs the starting script and renders
// the bus, the frames of the last command, every host's neighbor table and
// the console; the client redraws the same parts after each command.

import { esc } from "../../shared/format";
import { DELAY_PROBE, HOSTS, Lan, macOf, MCAST_PROBES, runScript, short, UCAST_PROBES, type Entry, type Frame, type HostId } from "./model";

export const DEFAULT_SCRIPT = "A ping C";
export const MAX_ROWS = 6;
const COL0 = 74;
const COLW = 126;
const TOP = 58;
const ROWH = 25;
export const BUS_H = TOP + 14 + MAX_ROWS * ROWH;
const colX = (h: HostId) => COL0 + HOSTS.indexOf(h) * COLW;
const NAMES: Record<HostId, string> = { A: "A", B: "B", C: "C", R: "Router", M: "M (attacker)" };

export interface LogLine {
  kind: "cmd" | "note" | "error";
  text: string;
}

const label = (f: Frame): string => {
  if (f.arp) {
    if (f.arp.op === 1) return f.arp.spa === f.arp.tpa ? `${f.arp.spa} announce` : `who-has ${f.arp.tpa}`;
    return `${f.arp.spa} is-at ${short(f.arp.sha)}`;
  }
  return f.ip!.kind === "echo-request" ? `ping ${f.ip!.dst}` : `reply ${f.ip!.src}`;
};

const secs = (ms: number) => (ms / 1000).toFixed(3);

export function busSvg(lan: Lan, frames: Frame[]): string {
  const out: string[] = [];
  out.push(`<line class="arp-console-wire" x1="8" x2="${COL0 + 4 * COLW + 50}" y1="${TOP}" y2="${TOP}"/>`);
  for (const h of HOSTS) {
    const x = colX(h);
    const ips = lan.hosts[h].ips.join(", ") || "no address";
    out.push(
      `<line class="arp-console-life" x1="${x}" x2="${x}" y1="${TOP}" y2="${BUS_H}"/>`,
      `<text class="arp-console-host${h === "M" ? " arp-console-attacker" : ""}" x="${x}" y="15" text-anchor="middle">${NAMES[h]}</text>`,
      `<text class="arp-console-addr" x="${x}" y="31" text-anchor="middle">${esc(ips)}</text>`,
      `<text class="arp-console-addr" x="${x}" y="45" text-anchor="middle">${short(macOf(h))}</text>`,
      `<circle class="arp-console-tap" cx="${x}" cy="${TOP}" r="3.5"/>`,
    );
  }
  const shown = frames.slice(-MAX_ROWS);
  if (!frames.length) out.push(`<text class="arp-console-none" x="${COL0 + 2 * COLW}" y="${TOP + 40}" text-anchor="middle">no frames in the last command</text>`);
  else if (frames.length > shown.length)
    out.push(`<text class="arp-console-time" x="4" y="${TOP + 12}">+${frames.length - shown.length} earlier</text>`);
  shown.forEach((f, i) => {
    const y = TOP + 14 + i * ROWH + ROWH / 2 + 4;
    const x1 = colX(f.from);
    const cls = f.arp ? (f.dstMac.startsWith("ff") ? "arp-console-bcast" : "arp-console-arp") : "arp-console-ip";
    out.push(`<text class="arp-console-time" x="4" y="${y + 4}">${secs(f.t)}</text>`);
    if (f.to === "all") {
      const xs = HOSTS.filter((h) => h !== f.from).map(colX);
      const lo = Math.min(x1, ...xs);
      const hi = Math.max(x1, ...xs);
      out.push(`<line class="${cls}" x1="${lo}" x2="${hi}" y1="${y}" y2="${y}"/>`);
      for (const x of xs) out.push(`<circle class="${cls}-dot" cx="${x}" cy="${y}" r="3.5"/>`);
      out.push(`<circle class="${cls}-src" cx="${x1}" cy="${y}" r="4.5"/>`);
      const mid = x1 < COL0 + 2 * COLW ? x1 + COLW : x1 - COLW;
      out.push(`<text class="arp-console-flabel" x="${mid}" y="${y - 5}" text-anchor="middle">${esc(label(f))} (broadcast)</text>`);
    } else {
      const x2 = colX(f.to);
      const dir = Math.sign(x2 - x1);
      out.push(
        `<line class="${cls}" x1="${x1}" x2="${x2 - dir * 6}" y1="${y}" y2="${y}"/>`,
        `<path class="${cls}-head" d="M${x2} ${y}l${-dir * 8} -4.5v9z"/>`,
        `<text class="arp-console-flabel" x="${(x1 + x2) / 2}" y="${y - 5}" text-anchor="middle">${esc(label(f))}</text>`,
      );
    }
  });
  return `<svg class="arp-console-svg" viewBox="0 0 ${COL0 + 4 * COLW + 56} ${BUS_H}" role="img" aria-label="${esc(
    `Hosts on one Ethernet and the ${frames.length} frame${frames.length === 1 ? "" : "s"} sent by the last command: ${frames.map((f) => `${f.from} to ${f.to === "all" ? "everyone" : f.to}, ${label(f)}`).join("; ")}`,
  )}">${out.join("")}</svg>`;
}

function timing(lan: Lan, h: HostId, e: Entry): string {
  const now = lan.now;
  const s = (ms: number) => `${Math.max(0, Math.ceil(ms / 1000))} s`;
  switch (e.state) {
    case "REACHABLE":
      return `${s(e.confirmed + lan.hosts[h].reach - now)} left`;
    case "DELAY":
      return `probe in ${s(e.updated + DELAY_PROBE - now)}`;
    case "PROBE":
      return `probe ${e.probes}/${UCAST_PROBES}`;
    case "INCOMPLETE":
      return `request ${e.probes}/${MCAST_PROBES}`;
    case "STALE":
      return `for ${s(now - e.updated)}`;
    default:
      return "";
  }
}

export function tablesHtml(lan: Lan): string {
  return HOSTS.map((h) => {
    const rows = lan.table(h);
    const body = rows.length
      ? rows
          .map((e) => {
            const owner = lan.ownerOf(e.ip);
            const wrong = e.mac && owner && e.mac !== macOf(owner) && e.state !== "FAILED";
            return `<li${wrong ? ' class="arp-console-wrong"' : ""}><span>${e.ip} ${e.mac ? short(e.mac) : "—"}</span><span><span class="arp-console-st arp-console-st-${e.state.toLowerCase()}">${e.state}</span> ${timing(lan, h, e)}</span></li>`;
          })
          .join("")
      : `<li class="arp-console-empty">empty</li>`;
    const poisoned = rows.some((e) => {
      const owner = lan.ownerOf(e.ip);
      return e.mac && owner && e.mac !== macOf(owner) && e.state !== "FAILED";
    });
    return `<div class="arp-console-card"><p class="arp-console-cardhead"><strong>${NAMES[h]}</strong> <span>${esc(lan.hosts[h].ips.join(", ") || "no address")}</span>${poisoned ? ` <em>wrong MAC</em>` : ""}</p><ul class="arp-console-list">${body}</ul></div>`;
  }).join("");
}

export function logHtml(lines: LogLine[]): string {
  return lines
    .slice(-40)
    .map((l) => `<p class="arp-console-l-${l.kind}">${l.kind === "cmd" ? "$ " : ""}${esc(l.text)}</p>`)
    .join("");
}

/** Runs a command and appends its console lines. */
export function exec(lan: Lan, log: LogLine[], line: string): Frame[] {
  const start = lan.frames.length;
  const notes = lan.notes.length;
  const t0 = lan.now;
  log.push({ kind: "cmd", text: line.trim() });
  const err = lan.command(line);
  if (err) {
    log.push({ kind: "error", text: err });
    return [];
  }
  for (const n of lan.notes.slice(notes)) log.push({ kind: "note", text: `${secs(n.t)}  ${n.text}` });
  const frames = lan.frames.slice(start);
  log.push({ kind: "note", text: `${frames.length} frame${frames.length === 1 ? "" : "s"}; clock ${secs(t0)} → ${secs(lan.now)} s` });
  return frames;
}

export function start(script: string): { lan: Lan; log: LogLine[]; frames: Frame[] } {
  const lan = runScript("").lan;
  const log: LogLine[] = [];
  let frames: Frame[] = [];
  for (const cmd of script.split(";").map((s) => s.trim()).filter(Boolean)) frames = exec(lan, log, cmd);
  return { lan, log, frames };
}

export const EXAMPLES = ["A ping C", "wait 40", "C ping A", "M reply 10.0.0.1 is-at M to A", "A ping 198.51.100.7", "move 10.0.0.9 to B", "B garp 10.0.0.9"];

export interface Props {
  script?: unknown;
}

export function render(props: Props): string {
  const script = typeof props.script === "string" ? props.script : DEFAULT_SCRIPT;
  const { lan, log, frames } = start(script);
  const examples = EXAMPLES.map((c) => `<button type="button" data-cmd="${esc(c)}" disabled>${esc(c)}</button>`).join("");
  return [
    `<figure class="arp-console" data-script="${esc(script)}">`,
    `<div class="arp-console-bus" data-part="bus">${busSvg(lan, frames)}</div>`,
    `<div class="arp-console-tables" data-part="tables">${tablesHtml(lan)}</div>`,
    `<div class="arp-console-term">`,
    `<div class="arp-console-log" data-part="log" role="log" aria-live="polite">${logHtml(log)}</div>`,
    `<form class="arp-console-form"><label><span aria-hidden="true">$</span><input type="text" name="cmd" autocomplete="off" spellcheck="false" aria-label="Command" placeholder="A ping C" disabled></label><button type="submit" name="run" disabled>Run</button><button type="button" name="reset" disabled>Reset</button></form>`,
    `<p class="arp-console-try"><span>Try</span>${examples}</p>`,
    `</div>`,
    `<figcaption>Simulated LAN running Linux's neighbor state machine at default settings (reachable time randomized to 15–45 s per host, 5 s delay before probing, 3 requests 1 s apart). Commands: <code>A ping C</code>, <code>wait 40</code>, <code>M reply 10.0.0.1 is-at M to A</code> (a forged reply; leave out <code>to A</code> to broadcast it), <code>B garp 10.0.0.9</code>, <code>move 10.0.0.9 to B</code>, <code>A flush</code>. Each command takes one simulated second. A red row maps an address to a MAC that does not hold it.</figcaption>`,
    `</figure>`,
  ].join("");
}

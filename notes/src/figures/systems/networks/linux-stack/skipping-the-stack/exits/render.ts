// Markup for the path with its exits: the kernel's stations from the card to
// the program, how many packets reached each, and what leaving there costs.

import costs from "./costs.json" with { type: "json" };
import { EXITS, N, reads, walk, type Exit, type Packets, type Station } from "./model.ts";

interface Cost { kernel: number; program: number }
type Costs = Record<Exit, Cost & { apart?: Cost }>;
const COSTS: Costs = costs;
/** What an exit costs with the program on the kernel thread's core, or on another. */
export const cost = (e: Exit, apart: boolean): Cost => (apart && COSTS[e].apart) || COSTS[e];
/** One scale for all the bars in every state, in ns. */
export const SCALE = Math.ceil(Math.max(...EXITS.map((e) => cost(e, true).kernel + cost(e, true).program)) / 100) * 100;
/** 84 bytes on the wire at 100 Gbit/s. */
export const BUDGET = (84 * 8) / 100;

/** Buffers that 100 packets of one flow arrived in, as recorded in seen-merged.jsonl. */
export const MERGED = 2;

export const EXIT_NAMES: Record<Exit, string> = {
  xdp_drop: "XDP drop",
  xsk: "AF_XDP socket",
  tc_drop: "tc drop",
  raw_drop: "prerouting drop",
  input_drop: "input drop",
  sock_filter: "socket filter",
  recv: "recv",
  recvmmsg: "recvmmsg",
  recv_gro: "recv, merged",
};
const PACKET_NAMES: Record<Packets, string> = { plain: "whole", fragments: "in two fragments", badsum: "with a bad checksum" };

const PATH: { station: Station; name: string; exits: Exit[] }[] = [
  { station: "card", name: "The driver has the frame", exits: ["xdp_drop", "xsk"] },
  { station: "tap", name: "Gets a socket buffer, shows in tcpdump", exits: ["tc_drop"] },
  { station: "ip", name: "IP checks the header and counts it", exits: ["raw_drop"] },
  { station: "whole", name: "Route found, fragments joined", exits: ["input_drop"] },
  { station: "udp", name: "UDP finds the socket, checks the sum", exits: ["sock_filter"] },
  { station: "queue", name: "Queued, and the program woken", exits: ["recv", "recvmmsg", "recv_gro"] },
];

const pct = (ns: number): string => `${((ns / SCALE) * 100).toFixed(2)}%`;

function bar(exit: Exit, apart: boolean): string {
  const { kernel, program } = cost(exit, apart);
  return `<span class="se-bar"><i class="se-kernel" style="width:${pct(kernel)}"></i>${program ? `<i class="se-program" style="width:${pct(program)}"></i>` : ""}</span><span class="se-ns">${kernel + program}</span>`;
}

const inPieces = (station: Station): boolean => station === "card" || station === "tap" || station === "ip";

export function stateHtml(exit: Exit, packets: Packets, apart = false, live = false): string {
  const w = walk(exit, packets);
  // Two halves are drawn as wide as the one datagram they make.
  const width = (n: number, station: Station) => `${(n / (packets === "fragments" && inPieces(station) ? 2 * N : N)) * 100}%`;
  return PATH.map(({ station, name, exits }) => {
    const n = w.at[station];
    const note = station === "whole" && w.waiting ? `<em>${w.waiting} second halves wait for a first</em>` : station === "udp" && w.damaged ? `<em>${w.damaged} thrown out</em>` : "";
    let below = station === "queue" ? 0 : n - (station === "udp" ? w.damaged : 0);
    const rows = exits.map((e) => {
      const on = e === exit;
      if (on) below = Math.max(0, below - w.left);
      return `<li class="se-exit${on ? " se-on" : ""}"><span class="se-pipe" aria-hidden="true"><i style="width:${width(below, station)}"></i></span><div><span class="se-door"><button type="button" data-exit="${e}" aria-pressed="${on}"${live ? "" : " disabled"}>${EXIT_NAMES[e]}</button></span>${bar(e, apart)}</div></li>`;
    });
    const pieces = packets === "fragments" && inPieces(station) ? ' <span class="se-unit">halves</span>' : "";
    return `<li class="se-stage${n ? "" : " se-none"}"><span class="se-pipe"><i style="width:${width(n, station)}"></i><b>${n}</b></span><div class="se-name"><span>${name}</span>${pieces}${note}</div></li>
${rows.join("\n")}`;
  }).join("\n");
}

export function verdict(exit: Exit, packets: Packets): string {
  const w = walk(exit, packets);
  if (packets === "badsum") {
    if (exit === "xsk") return `<b>The program got all ${w.left}, damaged.</b> Nothing had checked them.`;
    if (w.damaged) return `<b>UDP threw all ${w.damaged} out</b> and counted them as checksum errors.`;
    return `<b>All ${w.left} dropped.</b> Nobody noticed the damage.`;
  }
  if (packets === "fragments") {
    if (exit === "xsk") return `<b>The program got ${w.left} first halves.</b> The second halves carry no port, so the rule let them go on without it.`;
    if (w.waiting) return `<b>${w.left} first halves dropped.</b> The second halves carry no port, so the rule let them pass.`;
    return `<b>${reads(exit) ? `The program got all ${w.left}` : `All ${w.left} dropped`}</b>, joined first.`;
  }
  if (exit === "recv_gro") return `<b>The program got all ${w.left}</b>, glued together. tcpdump and the IP counters saw them as ${MERGED}.`;
  const saw = !w.at.tap ? "Neither tcpdump nor the IP counters saw them." : !w.at.ip ? "tcpdump saw them, the IP counters didn’t." : "Both tcpdump and the IP counters saw them.";
  return `<b>${reads(exit) ? `The program got all ${w.left}` : `All ${w.left} dropped`}.</b> ${saw}`;
}

export function render(exit: Exit = "tc_drop", packets: Packets = "plain"): string {
  const pick = (Object.keys(PACKET_NAMES) as Packets[]).map((p) => `<label><input type="radio" name="packets" value="${p}"${p === packets ? " checked" : ""} disabled> ${PACKET_NAMES[p]}</label>`).join("");
  return `<fieldset class="se-pick"><legend>${N} packets</legend>${pick}</fieldset>
<label class="se-apart"><input type="checkbox" name="apart" disabled> program on another core</label>
<div class="se-head"><span>packets that got here</span><span><i class="se-kernel"></i> kernel <i class="se-program"></i> program, ns per packet</span></div>
<ol class="se-path" data-part="path">${stateHtml(exit, packets)}</ol>
<p class="se-budget"><span class="se-what">between packets at 100 Gbit/s</span><span class="se-bar"><i style="width:${pct(BUDGET)}"></i></span><span class="se-ns">6.7</span></p>
<p class="se-verdict" data-part="verdict" aria-live="polite">${verdict(exit, packets)}</p>`;
}

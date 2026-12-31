// Markup for the path with its exits: the kernel's stations from the card to
// the program, how many packets reached each, and what leaving there costs.

import costs from "./costs.json" with { type: "json" };
import { EXITS, N, glues, reads, walk, type Exit, type Packets, type Station } from "./model.ts";

/** What a whole packet costs at each exit, with the program on the kernel thread's core. */
export const COSTS: Record<Exit, { kernel: number; program: number }> = costs;
/** One scale for all the bars, in ns. */
export const SCALE = Math.ceil(Math.max(...EXITS.map((e) => COSTS[e].kernel + COSTS[e].program)) / 20) * 20;
/** 84 bytes on the wire at 100 Gbit/s. */
export const BUDGET = (84 * 8) / 100;

export const EXIT_NAMES: Record<Exit, string> = {
  xdp_drop: "XDP drop",
  xsk: "AF_XDP socket",
  tc_drop: "tc drop",
  raw_drop: "prerouting drop",
  input_drop: "input drop",
  sock_full: "full queue",
  recv: "recv",
  recvmmsg: "recvmmsg",
  recv_gro: "recv, merged",
};
const PACKET_NAMES: Record<Packets, string> = { plain: "whole", fragments: "in two fragments", badsum: "bad checksum" };

const PATH: { station: Station; name: string; exits: Exit[] }[] = [
  { station: "card", name: "The driver has the frame", exits: ["xdp_drop", "xsk"] },
  { station: "tap", name: "Socket buffer made, tcpdump gets its copy", exits: ["tc_drop"] },
  { station: "ip", name: "IP checks the header and counts it", exits: ["raw_drop"] },
  { station: "whole", name: "Route found, fragments joined", exits: ["input_drop"] },
  { station: "udp", name: "UDP verifies the checksum, finds the socket", exits: ["sock_full"] },
  { station: "queue", name: "Queued, and the program woken", exits: ["recv", "recvmmsg", "recv_gro"] },
];

const pct = (ns: number): string => `${((ns / SCALE) * 100).toFixed(2)}%`;

function bar(exit: Exit): string {
  const { kernel, program } = COSTS[exit];
  return `<span class="se-bar"><i class="se-kernel" style="width:${pct(kernel)}"></i>${program ? `<i class="se-program" style="width:${pct(program)}"></i>` : ""}</span><span class="se-ns">${kernel + program}</span>`;
}

const inPieces = (station: Station): boolean => station === "card" || station === "tap" || station === "ip";

export function stateHtml(exit: Exit, packets: Packets, live = false): string {
  const w = walk(exit, packets);
  // The stream is as wide as the data in it: two halves count as the one datagram they make, and a merged buffer as all of its packets.
  const each = (station: Station) => (packets === "fragments" && inPieces(station) ? 0.5 : glues(exit, packets) && station !== "card" ? N / w.at.tap : 1);
  const width = (n: number, station: Station) => `${((n * each(station)) / N) * 100}%`;
  return PATH.map(({ station, name, exits }) => {
    const n = w.at[station];
    const note = station === "whole" && w.waiting ? `<em class="se-note">${w.waiting} second fragments wait for the first</em>` : station === "udp" && w.damaged ? `<em class="se-note">${w.damaged} dropped</em>` : "";
    let below = station === "queue" ? 0 : n - (station === "udp" ? w.damaged : 0);
    const rows = exits.map((e) => {
      const on = e === exit;
      if (on) below = Math.max(0, below - w.left);
      return `<li class="se-exit${on ? " se-on" : ""}"><span class="se-pipe" aria-hidden="true"><i style="width:${width(below, station)}"></i></span><div><span class="se-door"><button class="se-button" type="button" data-exit="${e}" aria-pressed="${on}"${live ? "" : " disabled"}>${EXIT_NAMES[e]}</button></span>${bar(e)}</div></li>`;
    });
    const unit = packets === "fragments" && inPieces(station) ? "fragments" : glues(exit, packets) && station !== "card" ? "merged" : "";
    const pieces = unit && ` <span class="se-unit">${unit}</span>`;
    return `<li class="se-stage${n ? "" : " se-none"}"><span class="se-pipe"><i style="width:${width(n, station)}"></i><b>${n}</b></span><div class="se-name"><span>${name}</span>${pieces}${note}</div></li>
${rows.join("\n")}`;
  }).join("\n");
}

export function verdict(exit: Exit, packets: Packets): string {
  const w = walk(exit, packets);
  if (packets === "badsum") {
    if (exit === "xsk") return `<b>The program got all ${w.left} damaged packets.</b> This exit comes before UDP’s checksum check.`;
    if (w.damaged) return `<b>UDP dropped all ${w.damaged}</b> and counted them as checksum errors.`;
    return `<b>All ${w.left} dropped</b>, before UDP’s checksum check.`;
  }
  if (packets === "fragments") {
    if (exit === "xsk") return `<b>The program got ${w.left} first fragments.</b> The second ones carry no port, so the rule passed them to the stack.`;
    if (w.waiting) return `<b>${w.left} first fragments dropped.</b> The second ones carry no port, so the rule passed them.`;
    return `<b>${reads(exit) ? `The program got all ${w.left}` : `All ${w.left} dropped`}</b>, after reassembly${exit === "recv_gro" ? ". GRO doesn’t merge fragments" : ""}.`;
  }
  if (glues(exit, packets)) return `<b>The program got all ${w.left}</b>, merged. tcpdump and the IP counters show ${w.at.tap}.`;
  const saw = !w.at.tap ? "Neither tcpdump nor the IP counters show them." : !w.at.ip ? "tcpdump shows them, the IP counters don’t." : "Both tcpdump and the IP counters show them.";
  const what = reads(exit) ? `The program got all ${w.left}.` : `All ${w.left} dropped${exit === "sock_full" ? ", because the socket’s queue was full" : ""}.`;
  return `<b>${what}</b> ${saw}`;
}

export function render(exit: Exit = "tc_drop", packets: Packets = "plain"): string {
  const pick = (Object.keys(PACKET_NAMES) as Packets[]).map((p) => `<label class="se-kind"><input class="se-radio" type="radio" name="packets" value="${p}"${p === packets ? " checked" : ""} disabled> ${PACKET_NAMES[p]}</label>`).join("");
  return `<fieldset class="se-pick"><legend class="se-count">${N} packets</legend>${pick}</fieldset>
<div class="se-head"><span>packets that got here</span><span>CPU time per <b>whole</b> packet, ns: <span><i class="se-kernel"></i> kernel’s thread</span> <span><i class="se-program"></i> program and its calls</span></span></div>
<ol class="se-path${packets === "plain" ? "" : " se-other"}" data-part="path">${stateHtml(exit, packets)}</ol>
<p class="se-budget"><span class="se-what">time for one at 100 Gbit/s</span><span class="se-bar"><i style="width:${pct(BUDGET)}"></i></span><span class="se-ns">6.7</span></p>
<p class="se-verdict" data-part="verdict" aria-live="polite">${verdict(exit, packets)}</p>`;
}

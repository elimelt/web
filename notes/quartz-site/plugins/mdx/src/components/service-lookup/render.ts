// Markup for the Service lookup figure, a static figure built from the captured
// rules. Two presets share the model:
//   walk:    every Service in KUBE-SERVICES order with the number of rules the
//            first packet of a new connection is evaluated against in iptables
//            mode (fewest and most, over the endpoint choices) and in nftables
//            mode; then the full walk for one Service through both captured rule
//            sets, side by side, with one fixed set of random draws.
//   cascade: the KUBE-SVC chain of a 5-endpoint Service as a funnel: each rule's
//            quantized --probability threshold, the share of connections that
//            reach it and the share it picks, beside the endpoint shares
//            measured through the kernel in both modes.

import { esc, num } from "../../shared/format";
import { mulberry32 } from "../../shared/random";
import { DATA } from "./data";
import { cascade, parseRules, rand31From, threshold, walk, walkNft, type Chains, type Packet, type Walk } from "./model";

export interface Props {
  /** walk | cascade */
  preset?: string;
  caption?: string;
}

export interface FigState {
  preset: "walk" | "cascade";
  service: number; // index into DATA.services
  seed: number; // seed for the random draws of the connection walked in full
}

let parsed: Chains | null = null;
export function chains(): Chains {
  return (parsed ??= parseRules(DATA.lines));
}

export function stateFrom(props: Props): FigState {
  const preset = props.preset === "cascade" ? "cascade" : "walk";
  const dist = DATA.services.findIndex((s) => s.name === DATA.dist.service.name);
  // walk opens on the last Service in KUBE-SERVICES that has more than one endpoint
  const multi = DATA.services.map((v, i) => [i, chains()[v.chain].filter((r) => r.target.startsWith("KUBE-SEP")).length]).filter(([, n]) => n > 1);
  const last = multi.length ? multi[multi.length - 1][0] : DATA.services.length - 1;
  return { preset, service: preset === "cascade" ? dist : last, seed: 7 };
}

export function packetFor(i: number): Packet {
  const s = DATA.services[i];
  return { src: DATA.client, dst: s.ip, proto: s.proto, dport: s.port };
}

export function walkFor(s: FigState): Walk {
  return walk(chains(), "OUTPUT", packetFor(s.service), rand31From(mulberry32(s.seed)), DATA.local);
}

const short = (text: string, chain: string): string => text.replace(`-A ${chain} `, "").replace(/ -m (tcp|udp)\b/g, "");

/** The iptables column: each chain entered, with every rule evaluated. */
export function iptablesHtml(s: FigState): string {
  const w = walkFor(s);
  const c = chains();
  const rows: string[] = [];
  let cur = "";
  let skipped = 0;
  const flush = () => {
    if (skipped) rows.push(`<li class="svl-skip">${skipped} more rule${skipped > 1 ? "s" : ""} evaluated, no match</li>`);
    skipped = 0;
  };
  w.steps.forEach((st, k) => {
    if (st.chain !== cur) {
      flush();
      cur = st.chain;
      rows.push(`<li class="svl-chain">${esc(st.chain)}</li>`);
    }
    const r = c[st.chain][st.index - 1];
    // collapse long runs of non-matching KUBE-SERVICES rules, keeping the first two
    const prev = w.steps.slice(0, k).filter((x) => x.chain === st.chain && !x.matched).length;
    const nextIsMiss = w.steps[k + 1] && w.steps[k + 1].chain === st.chain && !w.steps[k + 1].matched;
    if (!st.matched && st.chain === "KUBE-SERVICES" && prev >= 2 && nextIsMiss) { skipped++; return; }
    flush();
    const draw = st.draw !== undefined ? ` <span class="svl-draw">draw ${st.draw.toLocaleString("en-US")} ${st.matched ? "&lt;" : "&ge;"} ${threshold(r.prob ?? 1).toLocaleString("en-US")}</span>` : "";
    rows.push(`<li class="svl-rule ${st.matched ? "svl-hit" : "svl-miss"}"><span class="svl-n">${r.index}</span><code>${esc(short(r.text, st.chain))}</code>${draw}</li>`);
  });
  flush();
  return `<ol class="svl-list">${rows.join("")}</ol>`;
}

export function nftHtml(s: FigState): string {
  const w = walkNft(DATA.nft, packetFor(s.service), mulberry32(s.seed + 1));
  const rows: string[] = [];
  let cur = "";
  for (const st of w.steps) {
    if (st.chain !== cur) { cur = st.chain; rows.push(`<li class="svl-chain">${esc(st.chain)}</li>`); }
    const text = st.rule.replace(/ comment "[^"]*"/, "");
    const rule = text.length > 120 ? text.slice(0, 117) + "..." : text;
    const note = st.note ? ` <span class="svl-draw">${esc(st.note)}</span>` : "";
    rows.push(`<li class="svl-rule svl-hit"><code>${esc(rule)}</code>${note}</li>`);
  }
  return `<ol class="svl-list">${rows.join("")}</ol>`;
}

export function walkReadout(s: FigState): string {
  const w = walkFor(s);
  const n = walkNft(DATA.nft, packetFor(s.service), mulberry32(s.seed + 1));
  const inServices = w.steps.filter((x) => x.chain === "KUBE-SERVICES").length;
  const big = DATA.scale.iptables["10000"], bigN = DATA.scale.nftables["10000"];
  const scale = big && bigN
    ? ` With 10,000 Services the KUBE-SERVICES chain holds 10,000 rules; the measured median connection setup to its first and last Service was ${num(big.first_us[0], 1)} and ${num(big.last_us[0], 1)} µs in iptables mode${big.runs === 1 ? " (one run)" : ""}, and ${num(bigN.first_us[0], 1)} and ${num(bigN.last_us[0], 1)} µs in nftables mode.`
    : "";
  return `iptables evaluated <b>${w.evaluated}</b> rules (${inServices} of them in KUBE-SERVICES) and DNATed to ${esc(w.dnat ?? "nothing")}; nftables evaluated <b>${n.evaluated}</b> rules with ${n.lookups} hash lookups and DNATed to ${esc(n.dnat ?? "nothing")}.${scale}`;
}

/** Rules evaluated for the first packet to Service i: in iptables mode when the cascade picks its
 * first endpoint (every statistic draw matches) and its last (none matches), and in nftables mode. */
export function ruleCounts(i: number): { name: string; fewest: number; most: number; nft: number; lookups: number } {
  const pkt = packetFor(i);
  const fewest = walk(chains(), "OUTPUT", pkt, () => 0, DATA.local).evaluated;
  const most = walk(chains(), "OUTPUT", pkt, () => 0x7fffffff, DATA.local).evaluated;
  const n = walkNft(DATA.nft, pkt, () => 0);
  return { name: DATA.services[i].name, fewest, most, nft: n.evaluated, lookups: n.lookups };
}

/** One row per Service, in KUBE-SERVICES order: iptables rules evaluated (a range when the
 * endpoint choice changes the count) against nftables rules evaluated. */
export function countsHtml(s: FigState): string {
  const rows = DATA.services.map((_, i) => ruleCounts(i));
  const max = Math.max(...rows.map((r) => r.most));
  const pct = (v: number) => ((100 * v) / max).toFixed(1);
  const body = rows
    .map((r, i) => {
      const range = r.most > r.fewest ? `${r.fewest}–${r.most}` : String(r.fewest);
      const extra = r.most > r.fewest ? `<span class="svl-b svl-b-range" style="left:${pct(r.fewest)}%;width:${pct(r.most - r.fewest)}%"></span>` : "";
      return `<li class="svl-crow${i === s.service ? " svl-cur" : ""}"><span class="svl-cname"><span class="svl-n">${i + 1}</span>${esc(r.name)}</span><span class="svl-track"><span class="svl-b svl-b-ipt" style="width:${pct(r.fewest)}%"></span>${extra}</span><span class="svl-cnum">${range}</span><span class="svl-track"><span class="svl-b svl-b-nft" style="width:${pct(r.nft)}%"></span></span><span class="svl-cnum">${r.nft}</span></li>`;
    })
    .join("");
  return `<ol class="svl-counts" aria-label="Rules evaluated per Service"><li class="svl-chead" aria-hidden="true"><span>Service, in KUBE-SERVICES order</span><span>iptables rules</span><span></span><span>nftables rules</span><span></span></li>${body}</ol>`;
}

/** The cascade as a funnel: per rule, the share of connections that reach it, split into the share
 * it picks and the share it passes on, next to the measured endpoint shares. */
export function cascadeHtml(): string {
  const probs = DATA.dist.probs;
  const cz = cascade(probs);
  const meas = DATA.dist.measured;
  const tot = (m: number[]) => m.reduce((a, b) => a + b, 0);
  const rows = probs.map((p, k) => {
    const last = k === probs.length - 1;
    const rule = last ? "(unconditional)" : `--probability ${p.toFixed(11)}`;
    const th = last ? "" : `${threshold(p).toLocaleString("en-US")} / 2<sup>31</sup>`;
    const chosen = `<span class="svl-b svl-b-chosen" style="width:${(100 * cz.chosen[k]).toFixed(1)}%"></span>`;
    const passed = `<span class="svl-b svl-b-passed" style="left:${(100 * cz.chosen[k]).toFixed(1)}%;width:${(100 * (cz.reach[k] - cz.chosen[k])).toFixed(1)}%"></span>`;
    const mi = meas.iptables[k] / tot(meas.iptables), mn = meas.nftables[k] / tot(meas.nftables);
    return `<tr><td><code>${rule}</code></td><td class="svl-th">${th}</td><td>${esc(DATA.dist.endpoints[k]).replace(":", ":<wbr>")}</td><td class="svl-funnel"><span class="svl-track">${chosen}${passed}</span><span class="svl-fnum">${num(cz.reach[k], 2)} reach, ${num(cz.chosen[k], 2)} picked</span></td><td class="svl-meas">${num(100 * mi, 1)}%<br/>${num(100 * mn, 1)}%</td></tr>`;
  });
  return `<table class="fig-table svl-table"><thead><tr><th>rule in ${esc(DATA.dist.service.chain)}</th><th class="svl-th">kernel threshold</th><th>endpoint</th><th>share of connections</th><th>measured, iptables<br/>nftables</th></tr></thead><tbody>${rows.join("")}</tbody></table>`;
}

export function cascadeReadout(): string {
  const cz = cascade(DATA.dist.probs);
  const conns = DATA.dist.connsPerRun * DATA.dist.runs;
  return `Each endpoint is picked with probability ${num(cz.chosen[0], 4)} after quantization, and a connection is tested against ${num(cz.expectedEvaluated, 2)} probability rules on average, (n + 1)/2 for n = ${DATA.dist.probs.length}. Measured shares are over ${conns.toLocaleString("en-US")} real connections per mode.`;
}

export function render(props: Props): string {
  const s = stateFrom(props);
  if (s.preset === "cascade") {
    const caption = props.caption ?? `The KUBE-SVC chain kube-proxy v1.38.0 wrote for a Service with five endpoints. Each rule but the last matches with probability 1/k of the k endpoints still left, stored as a 31-bit threshold that the kernel compares with a random number. The bar of each rule is the share of connections that reach it: the dark part is the share it picks, the light part the share it passes to the next rule. The last two columns are the endpoint shares measured through the kernel.`;
    return `<figure class="svl svl-cascade">
<div class="svl-title">Service ${esc(DATA.dist.service.name)}, ${DATA.dist.probs.length} endpoints</div>
${cascadeHtml()}
<p class="svl-readout">${cascadeReadout()}</p>
<figcaption>${esc(caption)}</figcaption>
</figure>`;
  }
  const svc = DATA.services[s.service];
  const caption = props.caption ?? `The first packet of a new connection from the node, walked through the nat rules kube-proxy v1.38.0 wrote for the same eight Services in iptables mode and nftables mode, both captured from a test namespace. The bars count the rules evaluated for each Service; in iptables mode the count grows with the Service's position in KUBE-SERVICES, and the light part is the extra probability rules tested when the cascade picks a later endpoint. Below, every rule evaluated for ${svc.name}, with one fixed set of random draws; a green bar marks a rule that matched.`;
  return `<figure class="svl svl-walk">
${countsHtml(s)}
<div class="svl-cols"><div class="svl-col"><div class="svl-head">iptables mode, connect to ${esc(svc.name)} (${esc(svc.ip)}:${svc.port})</div>${iptablesHtml(s)}</div><div class="svl-col"><div class="svl-head">nftables mode, same connection</div>${nftHtml(s)}</div></div>
<p class="svl-readout">${walkReadout(s)}</p>
<figcaption>${esc(caption)}</figcaption>
</figure>`;
}

// Markup for the Service lookup figure. Two presets share the model:
//   walk:    the first packet of a new connection to a chosen Service, walked
//            through the iptables nat rules kube-proxy wrote (every rule the
//            kernel evaluates is listed) and through the nftables table (one
//            verdict-map lookup); both rule sets are real captures.
//   cascade: the KUBE-SVC chain of a 5-endpoint Service, its quantized
//            --probability thresholds, one connection's random draws, and the
//            endpoint counts of many simulated connections next to the counts
//            measured through the kernel.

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
  seed: number; // seed for this connection's random draws
  sims: number; // simulated connections in the cascade histogram (0 = none yet)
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
  return { preset, service: preset === "cascade" ? dist : last, seed: 7, sims: preset === "cascade" ? DATA.dist.connsPerRun * DATA.dist.runs : 0 };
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

/** Endpoint counts from `n` simulated connections, using the same quantized thresholds. */
export function simulateCounts(seed: number, n: number): number[] {
  const rnd = rand31From(mulberry32(seed));
  const th = DATA.dist.probs.map((p, k) => (k === DATA.dist.probs.length - 1 ? Infinity : threshold(p)));
  const counts = th.map(() => 0);
  for (let i = 0; i < n; i++) {
    let k = 0;
    while (k < th.length - 1 && !(rnd() < th[k])) k++;
    counts[k]++;
  }
  return counts;
}

export function cascadeHtml(s: FigState): string {
  const probs = DATA.dist.probs;
  const cz = cascade(probs);
  const w = walkFor(s);
  const svc = DATA.dist.service.chain;
  const steps = w.steps.filter((x) => x.chain === svc && chains()[svc][x.index - 1].target.startsWith("KUBE-SEP"));
  const sim = s.sims ? simulateCounts(s.seed + 2, s.sims) : null;
  const meas = DATA.dist.measured;
  const totalMeas = (m: number[]) => m.reduce((a, b) => a + b, 0);
  const rows = probs.map((p, k) => {
    const st = steps[k]; // the k-th KUBE-SEP rule, if this connection reached it
    const state = !st ? "not reached" : st.matched ? "chosen" : "passed";
    const draw = st && st.draw !== undefined ? `${st.draw.toLocaleString("en-US")} ${st.matched ? "&lt;" : "&ge;"} ${threshold(p).toLocaleString("en-US")}` : st ? "no test (last rule)" : "";
    const bar = (v: number, cls: string) => `<span class="svl-bar ${cls}" style="width:${(v * 100 * 2.5).toFixed(1)}%"></span>`;
    const simv = sim ? sim[k] / s.sims : 0;
    const mi = meas.iptables[k] / totalMeas(meas.iptables), mn = meas.nftables[k] / totalMeas(meas.nftables);
    return `<tr class="svl-c-${state.replace(" ", "")}"><td><code>${k < probs.length - 1 ? `--probability ${p.toFixed(11)}` : "(always)"}</code></td><td>${esc(DATA.dist.endpoints[k])}</td><td>${num(cz.reach[k], 3)}</td><td>${num(cz.chosen[k], 4)}</td><td class="svl-state">${state}<br/><span class="svl-draw">${draw}</span></td><td class="svl-bars">${sim ? bar(simv, "svl-b-sim") : ""}${bar(mi, "svl-b-ipt")}${bar(mn, "svl-b-nft")}<span class="svl-pct">${sim ? num(100 * simv, 1) + "% / " : ""}${num(100 * mi, 1)}% / ${num(100 * mn, 1)}%</span></td></tr>`;
  });
  return `<table class="fig-table svl-table"><thead><tr><th>rule</th><th>endpoint</th><th>P(reached)</th><th>P(chosen)</th><th>this connection</th><th>share: ${sim ? "simulated / " : ""}measured iptables / nftables</th></tr></thead><tbody>${rows.join("")}</tbody></table>`;
}

export function cascadeReadout(s: FigState): string {
  const cz = cascade(DATA.dist.probs);
  const w = walkFor(s);
  const svcSteps = w.steps.filter((x) => x.chain === DATA.dist.service.chain).length;
  const m = DATA.dist.measured.iptables;
  const tot = m.reduce((a, b) => a + b, 0);
  return `This connection evaluated ${svcSteps} rules in the service chain (one masquerade check, then the cascade) and went to ${esc(w.dnat ?? "")}. Over all connections the cascade evaluates ${num(cz.expectedEvaluated, 2)} probability rules on average, (n + 1)/2 for n = ${DATA.dist.probs.length}. Measured through the kernel: ${tot.toLocaleString("en-US")} connections in iptables mode, ${m.map((v) => num((100 * v) / tot, 1) + "%").join(", ")}.`;
}

const serviceOptions = (s: FigState): string =>
  DATA.services
    .map((v, i) => `<option value="${i}"${i === s.service ? " selected" : ""}>${esc(v.name)} (rule ${i + 1} of ${DATA.services.length})</option>`)
    .join("");

export function render(props: Props): string {
  const s = stateFrom(props);
  if (s.preset === "cascade") {
    const caption = props.caption ?? `The KUBE-SVC chain kube-proxy v1.38.0 wrote for a Service with five endpoints. Each rule but the last matches with probability 1/k of the k endpoints still left, rounded by iptables to a 31-bit threshold that the kernel compares with a random number. "New connection" draws a fresh set of random numbers; the bars compare the share of each endpoint in ${(s.sims).toLocaleString("en-US")} simulated connections with ${(DATA.dist.connsPerRun * DATA.dist.runs).toLocaleString("en-US")} real connections per mode.`;
    return `<figure class="svl svl-cascade" data-state="${esc(JSON.stringify(s))}">
<div class="svl-controls"><span class="svl-title">Service ${esc(DATA.dist.service.name)}, ${DATA.dist.probs.length} endpoints</span><button type="button" name="again" disabled>New connection</button></div>
<div data-part="body">${cascadeHtml(s)}</div>
<p class="svl-readout" data-part="readout">${cascadeReadout(s)}</p>
<figcaption>${esc(caption)}</figcaption>
</figure>`;
  }
  const caption = props.caption ?? "The first packet of a new connection from the node, walked through the nat rules kube-proxy v1.38.0 wrote for the same eight Services in iptables mode (left) and nftables mode (right), both captured from a test namespace. Every rule the kernel evaluates is listed; a green bar marks a rule that matched. Random draws use a fixed seed; New connection changes them.";
  return `<figure class="svl svl-walk" data-state="${esc(JSON.stringify(s))}">
<div class="svl-controls"><label class="svl-pick">connect to <select name="service" disabled>${serviceOptions(s)}</select></label><button type="button" name="again" disabled>New connection</button></div>
<div class="svl-cols"><div class="svl-col"><div class="svl-head">iptables mode</div><div data-part="ipt">${iptablesHtml(s)}</div></div><div class="svl-col"><div class="svl-head">nftables mode</div><div data-part="nft">${nftHtml(s)}</div></div></div>
<p class="svl-readout" data-part="readout">${walkReadout(s)}</p>
<figcaption>${esc(caption)}</figcaption>
</figure>`;
}

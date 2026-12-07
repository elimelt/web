// Markup for the traceroute replay. One diagram of the path, a step control
// over probe/reply pairs, the decoded reply with its byte layout, and what
// the sender has inferred so far (the traceroute table, or the path MTU).
// The build renders the first step; the client redraws the same parts.

import { esc } from "../../shared/format";
import { DATA, layout, replay, typeName, type Decoded, type Preset, type Replay } from "./model";

export interface Props {
  preset?: string;
}

export interface State {
  preset: Preset;
  /** traceroute presets switch between UDP and ICMP probes */
  mode: Preset;
  run: Replay;
  /** index into run.steps */
  step: number;
}

/** The path, and the address each node answers from (its interface toward h1). */
export const NODES: { name: string; addr: string }[] = [
  { name: "h1", addr: "10.0.1.1" },
  { name: "r1", addr: "10.0.1.254" },
  { name: "r2", addr: "10.0.12.2" },
  { name: "r3", addr: "10.0.23.3" },
  { name: "h2", addr: "10.0.3.1" },
];
const LINK_MTU = [1500, 1500, 1400, 1500];

export const asPreset = (p?: string): Preset => (p === "icmp" || p === "pmtud" ? p : "udp");

export function initialState(props: Props = {}): State {
  const preset = asPreset(props.preset);
  return { preset, mode: preset, run: replay(DATA[preset]), step: 0 };
}

export function setMode(state: State, mode: Preset): void {
  state.mode = mode;
  state.run = replay(DATA[mode]);
  state.step = Math.min(state.step, state.run.steps.length - 1);
}

const nodeOf = (a: string) => NODES.findIndex((n) => n.addr === a);
const ms = (us: number) => (us / 1000).toFixed(3);
const hex4 = (n: number) => `0x${n.toString(16).padStart(4, "0")}`;
const f1 = (x: number) => x.toFixed(1);

const W = 600;
const H = 128;
const X = (i: number) => 50 + i * 125;
const NY = 62;
const R = 19;

export function diagram(state: State): string {
  const s = state.run.steps[state.step];
  const pr = state.run.decoded[s.probe];
  const rp = s.reply === null ? null : state.run.decoded[s.reply];
  const at = rp ? nodeOf(rp.src) : -1;
  const out: string[] = [];
  for (let i = 0; i < 4; i++) {
    const small = LINK_MTU[i] < 1500;
    out.push(`<line class="trr-link${small ? " trr-narrow" : ""}" x1="${X(i) + R}" y1="${NY}" x2="${X(i + 1) - R}" y2="${NY}"/>`);
    out.push(`<text class="trr-mtu${small ? " trr-narrow-t" : ""}" x="${f1((X(i) + X(i + 1)) / 2)}" y="${NY - 7}" text-anchor="middle">${LINK_MTU[i]}</text>`);
  }
  NODES.forEach((n, i) => {
    const host = n.name.startsWith("h");
    const cls = `trr-node${i === at ? " trr-hit" : ""}`;
    const shape = host
      ? `<rect x="${X(i) - R}" y="${NY - R}" width="${2 * R}" height="${2 * R}" rx="6"/>`
      : `<circle cx="${X(i)}" cy="${NY}" r="${R}"/>`;
    out.push(`<g class="${cls}">${shape}<text class="trr-name" x="${X(i)}" y="${NY + 5}" text-anchor="middle">${n.name}</text><text class="trr-addr" x="${X(i)}" y="${NY + R + 22}" text-anchor="middle">${n.addr}</text></g>`);
  });
  // probe: h1 to the node that answered (or as far as it went), on the upper lane
  const end = at > 0 ? at : NODES.length - 1;
  const py = NY - R - 14;
  const ry = NY - R - 4;
  out.push(`<g class="trr-probe"><line x1="${X(0)}" y1="${py}" x2="${X(end) - 9}" y2="${py}"/><polygon points="${X(end)},${py} ${X(end) - 10},${py - 5} ${X(end) - 10},${py + 5}"/></g>`);
  if (at > 0) {
    out.push(`<g class="trr-reply"><line x1="${X(at)}" y1="${ry}" x2="${X(0) + 9}" y2="${ry}"/><polygon points="${X(0)},${ry} ${X(0) + 10},${ry - 5} ${X(0) + 10},${ry + 5}"/></g>`);
  }
  const aria = `Probe ${state.step + 1}, TTL ${pr.ttl}${rp ? `, answered by ${NODES[at]?.name ?? rp.src} with ${typeName(rp.type!, rp.code!)}` : ", no reply"}.`;
  return `<svg class="trr-svg" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(aria)}">${out.join("")}</svg>`;
}

function probeText(d: Decoded, probeNo: number): string {
  const what = d.proto === 17 ? `UDP to port ${d.dport}` : `Echo Request, id ${hex4(d.key[1] as number)}, seq ${d.key[2]}`;
  return `#${probeNo}: ${what}, ${d.len} bytes, TTL ${d.ttl}${d.df ? ", DF" : ""}`;
}

/** The decoded reply: fields read from the captured bytes. */
export function decodePanel(state: State): string {
  const run = state.run;
  const s = run.steps[state.step];
  const pr = run.decoded[s.probe];
  const rows: [string, string][] = [["Probe", probeText(pr, state.step + 1)]];
  if (s.reply === null) {
    rows.push(["Reply", "none"]);
  } else {
    const rp = run.decoded[s.reply];
    rows.push(["Reply", `${typeName(rp.type!, rp.code!)} (type ${rp.type}, code ${rp.code})`]);
    rows.push(["From", `${rp.src}, ${rp.len} bytes, TTL ${rp.ttl}`]);
    if (rp.mtu) rows.push(["Next-hop MTU", String(rp.mtu)]);
    rows.push(["Checksums", `IP ${rp.ip_ok ? "valid" : "invalid"}, ICMP ${rp.icmp_ok ? "valid" : "invalid"}`]);
    if (rp.quoted) {
      const q = rp.quoted;
      const port = rp.key[0] === "udp" ? `UDP destination port ${rp.key[3]}` : `Echo seq ${rp.key[2]}`;
      rows.push(["Quoted", `IP ${q.src} → ${q.dst}, ${q.len} bytes, TTL ${q.ttl}, ID ${hex4(q.id)}; ${port}`]);
      rows.push(["Matches", `probe #${state.step + 1} (same IP ID and ${rp.key[0] === "udp" ? "ports" : "Echo id and seq"})`]);
    } else {
      rows.push(["Matches", `probe #${state.step + 1} (same Echo id ${hex4(rp.key[1] as number)} and seq ${rp.key[2]})`]);
    }
  }
  const dl = rows.map(([k, v]) => `<dt>${esc(k)}</dt><dd>${esc(v)}</dd>`).join("");
  let strip = "";
  if (s.reply !== null) {
    const parts = layout(run.packets[s.reply]);
    const total = parts.reduce((a, [, n]) => a + n, 0);
    strip = `<div class="trr-strip" role="img" aria-label="${esc(`${total} bytes: ${parts.map(([k, n]) => `${k} ${n}`).join(", ")}`)}">${parts
      .map(([k, n], i) => `<span class="trr-seg trr-seg${i}" style="flex-grow:${n}" title="${esc(k)}">${n}</span>`)
      .join("")}</div><p class="trr-strip-key">${parts.map(([k], i) => `<span><i class="trr-seg${i}"></i>${esc(k)}</span>`).join("")}<span>${total} bytes in all</span></p>`;
  }
  return `<dl class="trr-dl">${dl}</dl>${strip}`;
}

/** What the sender knows after this step. */
export function inferPanel(state: State): string {
  const run = state.run;
  if (state.mode === "pmtud") {
    const lines: string[] = [];
    run.steps.slice(0, state.step + 1).forEach((s, k) => {
      const pr = run.decoded[s.probe];
      const rp = s.reply === null ? null : run.decoded[s.reply];
      const before = k === 0 ? 1500 : run.pmtu[k - 1];
      lines.push(`send ${pr.len} bytes, DF → ${rp ? `${rp.type === 3 && rp.code === 4 ? "Frag Needed" : rp.type === 3 && rp.code === 3 ? "Port Unreachable" : typeName(rp.type!, rp.code!)} from ${rp.src}` : "no reply"}`);
      if (run.pmtu[k] !== before) lines.push(`path MTU to ${pr.dst}: ${before} → ${run.pmtu[k]}`);
      else if (rp && rp.src === pr.dst) lines.push(`${pr.len}-byte datagram reached ${pr.dst}`);
    });
    return `<pre class="trr-out">${esc(lines.join("\n"))}</pre>`;
  }
  const first = run.decoded[run.steps[0].probe];
  const lines = [esc(`traceroute to ${first.dst} (${first.dst}), 30 hops max, ${first.len} byte packets`)];
  let k = 0;
  for (const [ttl, probes] of run.hops) {
    const shown: string[] = [];
    let addr = "";
    for (const p of probes) {
      if (k > state.step) break;
      const cur = k === state.step;
      const txt = p === null ? "*" : `${ms(p[1])} ms`;
      if (p && p[0] !== addr) {
        shown.push(esc(p[0]));
        addr = p[0];
      }
      shown.push(cur ? `<b>${esc(txt)}</b>` : esc(txt));
      k++;
    }
    if (shown.length) lines.push(`${String(ttl).padStart(2)}  ${shown.join("  ")}`);
  }
  return `<pre class="trr-out">${lines.join("\n")}</pre>`;
}

export function narration(state: State): string {
  const run = state.run;
  const s = run.steps[state.step];
  const pr = run.decoded[s.probe];
  if (s.reply === null) return `Probe ${state.step + 1} drew no reply.`;
  const rp = run.decoded[s.reply];
  const at = nodeOf(rp.src);
  const name = at >= 0 ? NODES[at].name : rp.src;
  const last = state.step === run.steps.length - 1;
  if (rp.type === 11) {
    return `The probe leaves h1 with TTL ${pr.ttl}. It reaches ${name} with TTL ${rp.quoted!.ttl}, which ${name} would decrement to 0, so ${name} discards it and returns Time Exceeded from ${rp.src}, its interface toward h1. The quoted header identifies the probe.`;
  }
  if (rp.type === 3 && rp.code === 4) {
    return `The ${pr.len}-byte probe has DF set. ${name} would have to forward it onto the ${rp.mtu}-byte link, so it discards it and returns Fragmentation Needed with the next-hop MTU (${rp.mtu}) in the second word of the ICMP header. The reply carries ${rp.quoted!.bytes} bytes of the probe, as much as fits in 576 bytes.`;
  }
  if (rp.type === 3 && rp.code === 3) {
    const tail =
      state.mode === "pmtud"
        ? "The datagram has therefore crossed every link."
        : last
          ? "Traceroute stops after this hop."
          : "This TTL is enough to reach the destination.";
    return `The probe reaches ${name} with TTL ${rp.quoted!.ttl}. No socket is bound to port ${rp.key[3]}, so ${name} answers Port Unreachable. ${tail}`;
  }
  if (rp.type === 0) {
    return `The Echo Request reaches ${name}, which answers with an Echo Reply carrying the same id and sequence number${last ? "; traceroute stops after this hop" : ""}.`;
  }
  return `${name} answers with ${typeName(rp.type!, rp.code!)}.`;
}

export function stepLabel(state: State): string {
  return `probe ${state.step + 1} / ${state.run.steps.length}`;
}

export function render(props: Props = {}): string {
  const state = initialState(props);
  const modes =
    state.preset === "pmtud"
      ? ""
      : `<div class="trr-modes" role="group" aria-label="Probe type">${(
          [
            ["udp", "UDP probes"],
            ["icmp", "ICMP Echo probes"],
          ] as [Preset, string][]
        )
          .map(([m, label]) => `<button type="button" name="mode-${m}" aria-pressed="${m === state.mode}" disabled>${label}</button>`)
          .join("")}</div>`;
  return `<figure class="trr" data-preset="${state.preset}">
${modes}<div class="trr-chart" data-part="diagram">${diagram(state)}</div>
<div class="trr-steps">
<button type="button" name="first" aria-label="First probe" disabled>⏮</button>
<button type="button" name="prev" aria-label="Previous probe" disabled>◀</button>
<button type="button" name="next" aria-label="Next probe" disabled>▶</button>
<button type="button" name="last" aria-label="Last probe" disabled>⏭</button>
<output name="step">${stepLabel(state)}</output>
</div>
<p class="trr-narration" data-part="narration" aria-live="polite">${esc(narration(state))}</p>
<div class="trr-panels">
<div class="trr-panel"><p class="trr-head">Reply, decoded from the captured bytes</p><div data-part="decode">${decodePanel(state)}</div></div>
<div class="trr-panel"><p class="trr-head">${state.preset === "pmtud" ? "Sender's path MTU estimate" : "Sender's output"}</p><div data-part="infer">${inferPanel(state)}</div></div>
</div>
<figcaption>Replay of packets captured on h1 in a five-namespace Linux path (kernel 6.18). Numbers on the links are MTUs in bytes; round-trip times are those of veth links on one machine.</figcaption>
</figure>`;
}

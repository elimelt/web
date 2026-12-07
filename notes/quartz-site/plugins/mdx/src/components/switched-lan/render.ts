// Markup for the switched-LAN figure. Two views share one diagram:
//  - frames (presets "learning" and "storm"): send frames between hosts with
//    the spanning tree on or off and watch flooding, forwarding and the MAC
//    tables;
//  - stp (preset "stp"): step through the 802.1D protocol from power-on, a
//    link failure and the reconvergence, with every port's state over time.
// The build renders the preset's opening state; the client redraws the same
// parts with these functions.

import { esc } from "../../shared/format";
import {
  LAN,
  build,
  convergedActive,
  emptyFdb,
  runStp,
  sendFrame,
  type Change,
  type Fdb,
  type FrameResult,
  type Net,
  type PortState,
  type Role,
  type Run,
} from "./model";

export interface Props {
  preset?: string;
  fail?: string;
}

export type Mode = "frames" | "stp";

export interface State {
  preset: string;
  mode: Mode;
  net: Net;
  // frames view
  stp: boolean;
  fdb: Fdb;
  last: FrameResult | null;
  tree: boolean[];
  // stp view
  fail: number;
  run: Run | null;
  step: number;
}

/** Links a reader can fail in the stp view, by index into LAN.links. */
export const FAILS = [0, 1, 3];
export const SENDS: [string, number, number][] = [
  ["A → B", 0, 1],
  ["B → A", 1, 0],
  ["C → A", 2, 0],
  ["Broadcast from A", 0, -1],
];
const FAIL_AT = 41000;
const END = FAIL_AT + 60000;

const linkName = (net: Net, l: number) => `${net.topo.links[l].a}–${net.topo.links[l].b}`;

export function parseFail(net: Net, s?: string): number {
  const i = net.topo.links.findIndex((l) => `${l.a}-${l.b}` === s);
  return FAILS.includes(i) ? i : 0;
}

export function initialState(props: Props = {}): State {
  const net = build(LAN);
  const preset = props.preset === "storm" || props.preset === "stp" ? props.preset : "learning";
  const state: State = {
    preset,
    mode: preset === "stp" ? "stp" : "frames",
    net,
    stp: preset !== "storm",
    fdb: emptyFdb(net),
    last: null,
    tree: convergedActive(LAN),
    fail: parseFail(net, props.fail),
    run: null,
    step: 0,
  };
  if (state.mode === "stp") setFail(state, state.fail);
  if (preset === "storm") send(state, 0, -1);
  return state;
}

export function active(state: State): boolean[] {
  return state.stp ? state.tree : state.net.ports.map(() => true);
}

export function send(state: State, src: number, dst: number): void {
  state.last = sendFrame(state.net, state.fdb, active(state), src, dst);
}

export function setStp(state: State, on: boolean): void {
  state.stp = on;
  state.fdb = emptyFdb(state.net);
  state.last = null;
}

export function clearTables(state: State): void {
  state.fdb = emptyFdb(state.net);
  state.last = null;
}

export function setFail(state: State, link: number): void {
  state.fail = link;
  state.run = runStp(LAN, link, FAIL_AT, END);
  state.step = 0;
}

// ---------------------------------------------------------------------------
// Diagram

const W = 460;
const H = 300;
const BW = 100;
const BH = 42;
const HR = 14;
const SW_XY: Record<string, [number, number]> = { S1: [230, 40], S2: [118, 150], S3: [342, 150], S4: [230, 258] };
const HOST_XY: Record<string, [number, number]> = { A: [112, 258], B: [26, 150], C: [434, 150] };
const f1 = (x: number) => x.toFixed(1);

const STATE_CLASS: Record<PortState, string> = {
  disabled: "sl-dis",
  listening: "sl-lis",
  learning: "sl-lrn",
  forwarding: "sl-fwd",
  blocking: "sl-blk",
};

/** Where a link leaves a switch's box: the box edge along the line to the other end, plus a gap. */
function edgePoint(from: [number, number], to: [number, number], gap: number): [number, number] {
  const dx = to[0] - from[0];
  const dy = to[1] - from[1];
  const sx = Math.abs(dx) > 0 ? BW / 2 / Math.abs(dx) : Infinity;
  const sy = Math.abs(dy) > 0 ? BH / 2 / Math.abs(dy) : Infinity;
  const s = Math.min(sx, sy);
  const len = Math.hypot(dx, dy);
  return [from[0] + dx * s + (dx / len) * gap, from[1] + dy * s + (dy / len) * gap];
}

interface DiagramView {
  states: PortState[] | null;
  roles: Role[] | null;
  /** Per switch: second line of its box. */
  sub: string[] | null;
  frame: FrameResult | null;
  active: boolean[];
}

export function diagram(state: State): string {
  const v = view(state);
  const net = state.net;
  const out: string[] = [];
  const swXY = (sw: number) => SW_XY[net.topo.switches[sw].name];
  // host links
  net.ports.forEach((p) => {
    if (p.host < 0) return;
    const h = HOST_XY[net.topo.hosts[p.host].name];
    const s = swXY(p.sw);
    const e = edgePoint(s, h, 0);
    out.push(`<line class="sl-hostlink" x1="${f1(e[0])}" y1="${f1(e[1])}" x2="${f1(h[0])}" y2="${f1(h[1])}"/>`);
  });
  // traffic per link and direction
  const carried = new Map<number, number>(); // from-port -> copies
  if (v.frame) for (const hop of v.frame.hops) carried.set(hop.from, (carried.get(hop.from) ?? 0) + hop.copies);
  net.topo.links.forEach((l, i) => {
    const [pa, pb] = state.net.linkPorts[i];
    const a = SW_XY[l.a];
    const b = SW_XY[l.b];
    const down = v.states ? v.states[pa] === "disabled" : false;
    const blocked = v.states ? !down && (v.roles![pa] === "blocked" || v.roles![pb] === "blocked") : !(v.active[pa] && v.active[pb]);
    const ca = carried.get(pa) ?? 0;
    const cb = carried.get(pb) ?? 0;
    const cls = down ? "sl-link sl-down" : blocked ? "sl-link sl-off" : ca + cb > 0 ? "sl-link sl-hot" : "sl-link";
    out.push(`<line class="${cls}" x1="${a[0]}" y1="${a[1]}" x2="${b[0]}" y2="${b[1]}"/>`);
    const mx = (a[0] + b[0]) / 2;
    const my = (a[1] + b[1]) / 2;
    if (down) {
      out.push(`<path class="sl-x" d="M${f1(mx - 7)},${f1(my - 7)}L${f1(mx + 7)},${f1(my + 7)}M${f1(mx - 7)},${f1(my + 7)}L${f1(mx + 7)},${f1(my - 7)}"/>`);
    }
    if (l.cost !== 4) {
      // beside the count pill (44 px wide), on the side away from the hosts
      out.push(`<text class="sl-cost" x="${f1(mx + 27)}" y="${f1(my + 5)}">cost ${l.cost}</text>`);
    }
    if (ca + cb > 0) {
      if (ca + cb === 1) {
        const [from, to] = ca ? [a, b] : [b, a];
        const ux = (to[0] - from[0]) / Math.hypot(to[0] - from[0], to[1] - from[1]);
        const uy = (to[1] - from[1]) / Math.hypot(to[0] - from[0], to[1] - from[1]);
        const tx = mx + ux * 8;
        const ty = my + uy * 8;
        out.push(`<polygon class="sl-arrow" points="${f1(tx)},${f1(ty)} ${f1(tx - ux * 13 - uy * 7)},${f1(ty - uy * 13 + ux * 7)} ${f1(tx - ux * 13 + uy * 7)},${f1(ty - uy * 13 - ux * 7)}"/>`);
      } else {
        const label = ca + cb > 9999 ? `${Math.round((ca + cb) / 1000)}k` : String(ca + cb);
        out.push(`<g class="sl-count"><rect x="${f1(mx - 22)}" y="${f1(my - 11)}" width="44" height="22" rx="11"/><text x="${f1(mx)}" y="${f1(my + 5)}" text-anchor="middle">${label}</text></g>`);
      }
    }
  });
  // port markers
  if (v.states) {
    net.ports.forEach((p, i) => {
      if (p.host >= 0) return;
      const s = swXY(p.sw);
      const o = swXY(net.ports[p.peer].sw);
      const e = edgePoint(s, o, 9);
      const st = v.states![i];
      if (st === "disabled") return;
      const root = v.roles![i] === "root";
      out.push(`<circle class="sl-port ${STATE_CLASS[st]}${root ? " sl-rootport" : ""}" cx="${f1(e[0])}" cy="${f1(e[1])}" r="${root ? 7.5 : 6}"/>`);
    });
  } else {
    net.ports.forEach((p, i) => {
      if (p.host >= 0 || v.active[i]) return;
      const s = swXY(p.sw);
      const o = swXY(net.ports[p.peer].sw);
      const e = edgePoint(s, o, 9);
      out.push(`<circle class="sl-port sl-blk" cx="${f1(e[0])}" cy="${f1(e[1])}" r="6"/>`);
    });
  }
  // switches
  net.topo.switches.forEach((s, sw) => {
    const [x, y] = SW_XY[s.name];
    const sub = v.sub ? v.sub[sw] : "";
    const isRoot = v.sub ? state.run!.steps[state.step].root[sw] === s.id : false;
    out.push(
      `<g class="sl-switch${isRoot ? " sl-isroot" : ""}"><rect x="${x - BW / 2}" y="${y - BH / 2}" width="${BW}" height="${BH}" rx="6"/>` +
        `<text class="sl-name" x="${x}" y="${sub ? y - 3 : y + 5}" text-anchor="middle">${esc(s.name)}</text>` +
        (sub ? `<text class="sl-sub" x="${x}" y="${y + 13}" text-anchor="middle">${esc(sub)}</text>` : "") +
        `</g>`,
    );
  });
  // hosts
  net.topo.hosts.forEach((h, i) => {
    const [x, y] = HOST_XY[h.name];
    const got = v.frame ? v.frame.delivered[i] : 0;
    const src = v.frame ? v.frame.src === i : false;
    const cls = `sl-host${got ? " sl-got" : ""}${src ? " sl-src" : ""}`;
    out.push(`<g class="${cls}"><circle cx="${x}" cy="${y}" r="${HR}"/><text class="sl-name" x="${x}" y="${y + 5}" text-anchor="middle">${esc(h.name)}</text></g>`);
    if (got) {
      const label = got > 9999 ? `${Math.round(got / 1000)}k` : String(got);
      const above = y > 200;
      out.push(`<text class="sl-got-label" x="${x}" y="${above ? y - HR - 6 : y + HR + 16}" text-anchor="middle">${label}×</text>`);
    }
  });
  const aria = state.mode === "stp" ? `Port states at ${secs(state.run!.steps[state.step].t)}` : "Four switches S1 to S4 joined in loops, with hosts A, B and C";
  return `<svg class="sl-svg" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(aria)}">${out.join("")}</svg>`;
}

function view(state: State): DiagramView {
  if (state.mode === "stp") {
    const snap = state.run!.steps[state.step];
    const sub = state.net.topo.switches.map((_, sw) => {
      const root = state.net.topo.switches.find((s) => s.id === snap.root[sw])!.name;
      return snap.root[sw] === state.net.topo.switches[sw].id ? "root" : `root ${root} · ${snap.cost[sw]}`;
    });
    return { states: snap.state, roles: snap.role, sub, frame: null, active: [] };
  }
  return { states: null, roles: null, sub: null, frame: state.last, active: active(state) };
}

// ---------------------------------------------------------------------------
// Frames view: narration and tables

const hostName = (net: Net, h: number) => net.topo.hosts[h].name;
const swName = (net: Net, sw: number) => net.topo.switches[sw].name;
const list = (xs: string[]) => (xs.length <= 1 ? xs.join("") : `${xs.slice(0, -1).join(", ")} and ${xs[xs.length - 1]}`);

export function portLabel(net: Net, p: number): string {
  const port = net.ports[p];
  const to = port.host >= 0 ? hostName(net, port.host) : swName(net, net.ports[port.peer].sw);
  return `port ${port.no} (to ${to})`;
}

export function frameNarration(state: State): string {
  const net = state.net;
  const r = state.last;
  if (!r) {
    return state.stp
      ? "Spanning tree on: the ports drawn hollow are blocked, so S2–S3 and S2–S4 carry no frames. The tables are empty; send a frame."
      : "Spanning tree off: every port forwards. The tables are empty; send a frame.";
  }
  const src = hostName(net, r.src);
  const parts: string[] = [];
  const firsts = r.learned.filter(([, , , prev]) => prev < 0).map(([sw]) => swName(net, sw));
  if (firsts.length) parts.push(`${list(firsts)} learn${firsts.length === 1 ? "s" : ""} which port leads to ${src}.`);
  if (r.dst >= 0) {
    const dst = hostName(net, r.dst);
    if (r.flooded.length) parts.push(`${dst} is not in the table at ${list(r.flooded.map((s) => swName(net, s)))}, so the frame is flooded there.`);
    if (r.forwarded.length) parts.push(`${list(r.forwarded.map((s) => swName(net, s)))} ${r.forwarded.length === 1 ? "has" : "have"} an entry for ${dst} and forward${r.forwarded.length === 1 ? "s" : ""} on that port only.`);
  } else {
    parts.push("A broadcast is flooded at every switch.");
  }
  if (r.unbounded) {
    const moves = r.learned.filter(([sw, , , prev]) => sw === 0 && prev >= 0).length;
    parts.push(
      `With no hop count in the frame the copies never die out: after ${r.inFlight.length} hops ${r.inFlight[r.inFlight.length - 1].toLocaleString("en-US")} copies are still on the links, and S1's entry for ${src} has changed port ${moves} times.`,
    );
  } else {
    const extra = net.topo.hosts.map((_, i) => i).filter((i) => i !== r.src && i !== r.dst && r.delivered[i] > 0 && r.dst >= 0);
    const got = r.dst >= 0 ? r.delivered[r.dst] : 0;
    if (r.dst >= 0 && got === 0) parts.push(`${hostName(net, r.dst)} receives nothing: the frame reaches a switch whose entry for ${hostName(net, r.dst)} points back the way it came, and is dropped.`);
    else if (r.dst >= 0) parts.push(`${hostName(net, r.dst)} receives ${got === 1 ? "one copy" : `${got} copies`}${extra.length ? `; ${list(extra.map((i) => hostName(net, i)))} also receive${extra.length === 1 ? "s" : ""} one` : ""}.`);
    else parts.push(`Every other host receives exactly one copy, after ${r.inFlight.length + 1} switch hops at most.`);
  }
  return parts.join(" ");
}

export function inFlight(state: State): string {
  const r = state.last;
  if (!r || !r.unbounded) return "";
  return `Copies on the links after each hop: ${r.inFlight.map((n) => n.toLocaleString("en-US")).join(", ")} …`;
}

export function tables(state: State): string {
  const net = state.net;
  const fresh = new Set((state.last?.learned ?? []).map(([sw, h]) => `${sw}:${h}`));
  return net.topo.switches
    .map((s, sw) => {
      const rows = [...state.fdb[sw].entries()]
        .sort((a, b) => a[0] - b[0])
        .map(([h, p]) => `<li class="${fresh.has(`${sw}:${h}`) ? "sl-fresh" : ""}"><b>${esc(hostName(net, h))}</b> → ${esc(portLabel(net, p))}</li>`)
        .join("");
      return `<div class="sl-table"><div class="sl-thead">${esc(s.name)}</div><ul>${rows || '<li class="sl-empty">empty</li>'}</ul></div>`;
    })
    .join("");
}

// ---------------------------------------------------------------------------
// STP view: narration, clock and the port-state timeline

export const secs = (ms: number) => `t = ${ms % 1000 === 0 ? String(ms / 1000) : (ms / 1000).toFixed(3).replace(/0+$/, "")} s`;

function causeText(cause: string): string {
  if (cause === "start") return "power-on";
  if (cause === "hello") return "the root's hello";
  if (cause === "carrier") return "loss of carrier";
  if (cause === "max-age") return "max age: nothing has refreshed the stored BPDU for 20 s";
  if (cause === "forward-delay") return "forward delay, 15 s";
  if (cause === "hold") return "a held BPDU";
  if (cause.startsWith("bpdu:")) return `BPDU from ${cause.slice(5)}`;
  return cause;
}

export function stpNarration(state: State): string {
  const run = state.run!;
  const net = state.net;
  const snap = run.steps[state.step];
  const ch: Change[] = run.changes.slice(snap.from, snap.to);
  const portName = (p: number) => `${swName(net, net.ports[p].sw)}'s port to ${net.ports[p].host >= 0 ? hostName(net, net.ports[p].host) : swName(net, net.ports[net.ports[p].peer].sw)}`;
  if (state.step === 0) {
    return "Power-on. Every switch claims to be the root and puts every port in listening, where it exchanges BPDUs but forwards no frames. Step forward.";
  }
  const parts: string[] = [];
  if (run.fail >= 0 && snap.t === run.failAt) parts.push(`Link ${linkName(net, run.fail)} fails; both switches see the carrier drop at once.`);
  // bridges: final belief at this instant
  const bridgeCh = new Set(ch.filter((c) => c.kind === "bridge").map((c) => c.at));
  for (const sw of [...bridgeCh].sort()) {
    const rootName = net.topo.switches.find((s) => s.id === snap.root[sw])!.name;
    if (snap.root[sw] === net.topo.switches[sw].id) parts.push(`${swName(net, sw)} hears no better root and claims to be the root itself.`);
    else parts.push(`${swName(net, sw)}: root ${rootName}, path cost ${snap.cost[sw]}, root port ${portLabel(net, snap.rootPort[sw]).replace("port ", "")}.`);
  }
  // ports: group bulk forward-delay moves
  const portCh = ch.filter((c) => c.kind === "port" && net.ports[c.at].host < 0);
  const groups = new Map<string, Change[]>();
  for (const c of portCh) {
    const key = `${c.from}>${c.to}>${c.cause}`;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key)!.push(c);
  }
  for (const cs of groups.values()) {
    const c = cs[0];
    const why = causeText(c.cause);
    if (cs.length > 2) parts.push(`${cs.length} switch ports move from ${c.from} to ${c.to} (${why}).`);
    else parts.push(`${list(cs.map((x) => portName(x.at)))}: ${c.from} → ${c.to} (${why}).`);
  }
  const hostMoves = ch.filter((c) => c.kind === "port" && net.ports[c.at].host >= 0);
  if (hostMoves.length && !portCh.length) parts.push(`The host ports move from ${hostMoves[0].from} to ${hostMoves[0].to}.`);
  if (state.step === run.steps.length - 1 && run.fail >= 0) {
    parts.push(`Every host can reach every other again, ${((snap.t - run.failAt) / 1000).toFixed(1)} s after the failure.`);
  }
  return parts.join(" ");
}

/** Interior link ports in the order the timeline lists them. */
export function timelineRows(net: Net): number[] {
  const rows: number[] = [];
  net.linkPorts.forEach(([a, b]) => rows.push(a, b));
  return rows;
}

const TW = 600;
const TL = 92;
const TR = 20;
const ROW = 22;
const TT = 6;

export function timeline(state: State): string {
  const run = state.run!;
  const net = state.net;
  const rows = timelineRows(net);
  const th = TT + rows.length * ROW + 42;
  const x = (t: number) => TL + (t / run.end) * (TW - TL - TR);
  const out: string[] = [];
  rows.forEach((p, i) => {
    const y = TT + i * ROW;
    const port = net.ports[p];
    const label = `${swName(net, port.sw)} → ${swName(net, net.ports[port.peer].sw)}`;
    out.push(`<text class="sl-row" x="${TL - 6}" y="${y + ROW / 2 + 4}" text-anchor="end">${esc(label)}</text>`);
    // segments from the change log
    let st: PortState = "disabled";
    let since = 0;
    const seg = (t1: number) => {
      if (t1 > since && st !== "disabled") {
        out.push(`<rect class="sl-seg ${STATE_CLASS[st]}" x="${f1(x(since))}" y="${y + 4}" width="${f1(Math.max(0.8, x(t1) - x(since)))}" height="${ROW - 8}"/>`);
      }
    };
    for (const c of run.changes) {
      if (c.kind !== "port" || c.at !== p) continue;
      seg(c.t);
      st = c.to as PortState;
      since = c.t;
    }
    seg(run.end);
  });
  for (let t = 0; t <= run.end; t += 10000) {
    out.push(`<line class="sl-grid" x1="${f1(x(t))}" x2="${f1(x(t))}" y1="${TT}" y2="${TT + rows.length * ROW}"/>`);
    out.push(`<text class="sl-tick" x="${f1(x(t))}" y="${TT + rows.length * ROW + 16}" text-anchor="middle">${t / 1000}</text>`);
  }
  out.push(`<text class="sl-tick" x="${TW - TR}" y="${th - 6}" text-anchor="end">seconds</text>`);
  if (run.fail >= 0) {
    out.push(`<line class="sl-failline" x1="${f1(x(run.failAt))}" x2="${f1(x(run.failAt))}" y1="${TT - 4}" y2="${TT + rows.length * ROW}"/>`);
  }
  const now = run.steps[state.step].t;
  out.push(`<line class="sl-now" x1="${f1(x(now))}" x2="${f1(x(now))}" y1="${TT - 4}" y2="${TT + rows.length * ROW + 2}"/>`);
  return `<svg class="sl-timeline" viewBox="0 0 ${TW} ${th}" role="img" aria-label="State of each switch port over time, with the failure of ${esc(run.fail >= 0 ? linkName(net, run.fail) : "no link")}">${out.join("")}</svg>`;
}

export const stepLabel = (state: State) => secs(state.run!.steps[state.step].t);

const LEGEND = `<span><i class="sl-fwd"></i>forwarding</span><span><i class="sl-lrn"></i>learning</span><span><i class="sl-lis"></i>listening</span><span><i class="sl-blk"></i>blocking</span>`;

export function render(props: Props = {}): string {
  const state = initialState(props);
  const net = state.net;
  if (state.mode === "stp") {
    const fails = FAILS.map((l) => `<button type="button" name="fail-${l}" aria-pressed="${l === state.fail}" disabled>Fail ${esc(linkName(net, l))}</button>`).join("");
    return `<figure class="sl" data-preset="stp" data-fail="${esc(net.topo.links[state.fail].a)}-${esc(net.topo.links[state.fail].b)}">
<div class="sl-controls" role="group" aria-label="Link to fail at t = 41 s">${fails}</div>
<div class="sl-diagram" data-part="diagram">${diagram(state)}</div>
<p class="sl-key">${LEGEND}<span><i class="sl-ring"></i>root port</span></p>
<div class="sl-steps">
<button type="button" name="first" aria-label="Power-on" disabled>⏮</button>
<button type="button" name="prev" aria-label="Previous event" disabled>◀</button>
<button type="button" name="next" aria-label="Next event" disabled>▶</button>
<button type="button" name="last" aria-label="Last event" disabled>⏭</button>
<output name="clock">${stepLabel(state)}</output>
</div>
<p class="sl-narration" data-part="narration" aria-live="polite">${stpNarration(state)}</p>
<div class="sl-timeline-wrap" data-part="timeline">${timeline(state)}</div>
<figcaption>Simulation of the 802.1D state machine as the Linux bridge implements it (hello 2 s, max age 20 s, forward delay 15 s). Each row is one switch's port toward a neighbour; the red line marks the failure.</figcaption>
</figure>`;
  }
  const sends = SENDS.map(([label, s, d]) => `<button type="button" name="send-${s}-${d < 0 ? "all" : d}" disabled>${esc(label)}</button>`).join("");
  return `<figure class="sl" data-preset="${esc(state.preset)}">
<div class="sl-controls">
<div class="sl-toggle" role="group" aria-label="Spanning tree"><span>Spanning tree</span><button type="button" name="stp-off" aria-pressed="${!state.stp}" disabled>off</button><button type="button" name="stp-on" aria-pressed="${state.stp}" disabled>on</button></div>
<div class="sl-sends" role="group" aria-label="Send a frame">${sends}<button type="button" name="clear" disabled>Clear tables</button></div>
</div>
<div class="sl-diagram" data-part="diagram">${diagram(state)}</div>
<p class="sl-narration" data-part="narration" aria-live="polite">${frameNarration(state)}</p>
<p class="sl-inflight" data-part="inflight">${inFlight(state)}</p>
<div class="sl-tables" data-part="tables">${tables(state)}</div>
<figcaption>Simulation. Each table maps a source MAC address to the port it last arrived on; a hollow port is blocked by the spanning tree. Numbers on links count the copies that crossed them in 10 hops.</figcaption>
</figure>`;
}

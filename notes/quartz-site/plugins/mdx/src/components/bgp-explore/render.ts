// Markup for the BGP path-exploration figure. The build renders the state just
// before the origin's change with every control disabled; the client redraws
// the same parts with these functions as the reader steps through the events.

import { esc } from "../../shared/format";
import { decision, preset, simulate, type Candidate, type Event, type Path, type Preset, type Run, type Step } from "./model";

export interface Props {
  preset?: string;
  event?: string;
  mrai?: string | number;
}

export interface State {
  preset: Preset;
  event: Event;
  mrai: number;
  seed: number;
  run: Run;
  step: number;
  focus: number;
}

export const asEvent = (e?: string): Event => (e === "announce" ? "announce" : "withdraw");
export const asMrai = (v?: string | number): number => (Number(v) === 30 ? 30 : 0);

export function initialState(props: Props = {}): State {
  const p = preset(props.preset);
  const event = asEvent(props.event);
  const mrai = asMrai(props.mrai);
  return { preset: p, event, mrai, seed: p.seed, run: simulate(p.topo, p.policy, event, mrai, p.seed), step: 0, focus: p.focus };
}

/** Switches the topology, keeping the event and MRAI; back to step 0. */
export function choosePreset(state: State, id: string): void {
  Object.assign(state, initialState({ preset: id, event: state.event, mrai: state.mrai }));
}

/** The options of the decision-table select for the state's topology. */
export function focusOptions(state: State): string {
  return state.preset.topo.nodes.map((n) => `<option value="${n}"${n === state.focus ? " selected" : ""}>AS ${n}</option>`).join("");
}

/** Changes the event or MRAI and reruns; keeps the step if it still exists. */
export function configure(state: State, event: Event, mrai: number, seed = state.seed): void {
  state.event = event;
  state.mrai = mrai;
  state.seed = seed;
  state.run = simulate(state.preset.topo, state.preset.policy, event, mrai, seed);
  state.step = Math.min(state.step, state.run.steps.length - 1);
}

const W = 600;
const PAD_X = 50;
const PAD_TOP = 42;
const PAD_BOT = 44;
const R = 18;
const f1 = (x: number) => x.toFixed(1);

function point(p: Preset, n: number): [number, number] {
  const [x, y] = p.xy[n];
  return [PAD_X + x * (W - 2 * PAD_X), PAD_TOP + y * (p.height - PAD_TOP - PAD_BOT)];
}

export const pathText = (path: Path | null): string => (path === null ? "no route" : path.length === 0 ? "origin" : path.join(" "));

/** Seconds as ms below 1 s, else s. */
export function fmtTime(t: number): string {
  if (t < 1) return `${(t * 1000).toFixed(1)} ms`;
  return `${t.toFixed(2)} s`;
}

const current = (s: State): Step => s.run.steps[s.step];

/** The origin's state when it has no route: before an announcement it has none yet. */
const originGone = (s: State): string => (s.event === "announce" ? "not announced" : "withdrawn");

export function chart(state: State): string {
  const p = state.preset;
  const st = current(state);
  const snap = st.snap;
  const out: string[] = [];
  const gr = p.policy === "gr";
  for (const [a, b, kind] of p.topo.edges) {
    const [x1, y1] = point(p, a);
    const [x2, y2] = point(p, b);
    const cls = gr && kind === "peer" ? "bgpx-edge bgpx-peer" : "bgpx-edge";
    out.push(`<line class="${cls}" x1="${f1(x1)}" y1="${f1(y1)}" x2="${f1(x2)}" y2="${f1(y2)}"/>`);
  }
  // in-flight UPDATEs: one arrow per session direction, coloured by the next message on it
  const seen = new Set<string>();
  for (const m of snap.inFlight) {
    const key = `${m.from}>${m.to}`;
    if (seen.has(key)) continue;
    seen.add(key);
    const [x1, y1] = point(p, m.from);
    const [x2, y2] = point(p, m.to);
    const len = Math.hypot(x2 - x1, y2 - y1);
    const ux = (x2 - x1) / len;
    const uy = (y2 - y1) / len;
    const nx = -uy;
    const ny = ux;
    const off = 6;
    const sx = x1 + ux * (R + 3) + nx * off;
    const sy = y1 + uy * (R + 3) + ny * off;
    const tx = x2 - ux * (R + 3) + nx * off;
    const ty = y2 - uy * (R + 3) + ny * off;
    const bx = tx - ux * 10;
    const by = ty - uy * 10;
    const cls = m.route === null ? "bgpx-msg bgpx-wd" : "bgpx-msg bgpx-ann";
    out.push(
      `<g class="${cls}"><line x1="${f1(sx)}" y1="${f1(sy)}" x2="${f1(bx)}" y2="${f1(by)}"/><polygon points="${f1(tx)},${f1(ty)} ${f1(bx + nx * 5)},${f1(by + ny * 5)} ${f1(bx - nx * 5)},${f1(by - ny * 5)}"/></g>`,
    );
  }
  const held = new Set(snap.held.map(([a]) => a));
  p.topo.nodes.forEach((n, i) => {
    const [x, y] = point(p, n);
    const best = snap.best[i];
    const origin = n === p.topo.origin;
    const touched = st.kind === "msg" ? st.to === n : st.kind === "timer" ? st.from === n : st.kind === "origin" && origin;
    const cls = ["bgpx-node", origin ? "bgpx-origin" : "", best === null ? "bgpx-none" : "", touched ? "bgpx-now" : "", held.has(n) ? "bgpx-held" : ""]
      .filter(Boolean)
      .join(" ");
    const where = p.label[n];
    const lx = where === "left" ? x - R - 7 : where === "right" ? x + R + 7 : x;
    const ly = where === "above" ? y - R - 9 : where === "below" ? y + R + 20 : y + 5;
    const anchor = where === "left" ? "end" : where === "right" ? "start" : "middle";
    const label = origin ? (best === null ? originGone(state) : "origin") : pathText(best);
    out.push(
      `<g class="${cls}"><circle class="bgpx-ring" cx="${f1(x)}" cy="${f1(y)}" r="${R + 5}"/><circle cx="${f1(x)}" cy="${f1(y)}" r="${R}"/><text class="bgpx-name" x="${f1(x)}" y="${f1(y + 5)}" text-anchor="middle">${n}</text><text class="bgpx-path" x="${f1(lx)}" y="${f1(ly)}" text-anchor="${anchor}">${esc(label)}</text></g>`,
    );
  });
  const aria = `Simulation, ${stepTitle(state)}. Best AS paths: ${p.topo.nodes.map((n, i) => `AS ${n}: ${pathText(snap.best[i])}`).join("; ")}.`;
  return `<svg class="bgpx-svg" viewBox="0 0 ${W} ${p.height}" role="img" aria-label="${esc(aria)}">${out.join("")}</svg>`;
}

export function stepTitle(state: State): string {
  const st = current(state);
  if (st.kind === "start") return state.event === "withdraw" ? "converged, before the withdrawal" : "before the announcement";
  return `t = ${fmtTime(st.snap.t)}`;
}

function routeWords(route: Path | null): string {
  return route === null ? "a withdrawal" : `path ${route.join(" ")}`;
}

export function narration(state: State): string {
  const p = state.preset;
  const st = current(state);
  const o = p.topo.origin;
  const last = state.step === state.run.steps.length - 1;
  let text: string;
  if (st.kind === "start") {
    text =
      state.event === "withdraw"
        ? `Every AS holds a route to AS ${o}'s prefix. Step forward to have AS ${o} withdraw it.`
        : `No AS has a route yet. Step forward to have AS ${o} announce its prefix.`;
  } else if (st.kind === "origin") {
    const n = st.snap.sent;
    text = `AS ${o} ${state.event === "withdraw" ? "withdraws" : "announces"} the prefix and sends ${n} UPDATE${n === 1 ? "" : "s"}, one to each neighbor.`;
  } else if (st.kind === "timer") {
    text = `The MRAI timer of AS ${st.from} for AS ${st.to} expires, so AS ${st.from} now sends the update it held: ${routeWords(st.route)}.`;
  } else {
    const changed = (st.before === null) !== (st.after === null) || (st.before !== null && st.after !== null && st.before.join() !== st.after.join());
    text = `AS ${st.to} receives ${routeWords(st.route)} from AS ${st.from}. `;
    text += changed ? `Its best route changes from ${pathText(st.before)} to ${pathText(st.after)}.` : `Its best route stays ${pathText(st.after)}.`;
    const heldBy = st.snap.held.filter(([a]) => a === st.to).length;
    if (changed && heldBy) text += ` The MRAI timer holds the change to ${heldBy} neighbor${heldBy === 1 ? "" : "s"}.`;
  }
  if (last && st.kind !== "start") text += ` Converged after ${state.run.sent} UPDATEs.`;
  return esc(text);
}

export function tally(state: State): string {
  const st = current(state);
  const r = state.run;
  const sent = st.kind === "start" ? 0 : st.snap.sent;
  const wd = st.kind === "start" ? 0 : st.snap.withdrawals;
  return `<span>${esc(stepTitle(state))}</span><span>UPDATEs sent <b>${sent}</b> (${wd} withdrawal${wd === 1 ? "" : "s"})</span><span>settles at <b>${fmtTime(r.settle)}</b> after ${r.sent} UPDATEs</span>`;
}

const REL_SHORT: Record<string, string> = { customer: "cust", peer: "peer", provider: "prov" };
const VERDICT: Record<string, string> = {
  best: "selected",
  own: "own route wins",
  none: "–",
  loop: "own AS in path",
  "local-pref": "lower pref",
  longer: "longer path",
  newer: "newer route",
  "higher-id": "higher AS no.",
};

function maxRows(p: Preset): number {
  const deg = new Map<number, number>();
  for (const [a, b] of p.topo.edges) {
    deg.set(a, (deg.get(a) ?? 0) + 1);
    deg.set(b, (deg.get(b) ?? 0) + 1);
  }
  return Math.max(...deg.values()) + 1;
}

export function table(state: State): string {
  const p = state.preset;
  const st = current(state);
  const me = state.focus;
  const rows: Candidate[] = decision(p.topo, p.policy, st.snap, me);
  const i = p.topo.nodes.indexOf(me);
  const own = st.snap.best[i] !== null && st.snap.best[i]!.length === 0;
  const body: string[] = [];
  if (me === p.topo.origin) {
    body.push(`<tr${own ? ' class="bgpx-win"' : ""}><td>own</td><td>${own ? "(local)" : "–"}</td><td>–</td><td>${own ? "selected" : originGone(state)}</td></tr>`);
  }
  for (const c of rows) {
    const from = c.rel ? `${c.from} ${REL_SHORT[c.rel]}` : String(c.from);
    const path = c.route === null ? "–" : c.route.join(" ");
    body.push(`<tr${c.verdict === "best" ? ' class="bgpx-win"' : ""}><td>${esc(from)}</td><td>${esc(path)}</td><td>${c.route === null ? "–" : c.lp}</td><td>${esc(VERDICT[c.verdict])}</td></tr>`);
  }
  while (body.length < maxRows(p)) body.push(`<tr class="bgpx-pad"><td>&nbsp;</td><td></td><td></td><td></td></tr>`);
  return `<table class="bgpx-table"><thead><tr><th>From</th><th>AS path</th><th>Pref</th><th>Result</th></tr></thead><tbody>${body.join("")}</tbody></table>`;
}

export function stepLabel(state: State): string {
  return `${state.step} / ${state.run.steps.length - 1}`;
}

export function render(props: Props = {}): string {
  const state = initialState(props);
  const p = state.preset;
  const btn = (name: string, label: string, pressed: boolean) => `<button type="button" name="${name}" aria-pressed="${pressed}" disabled>${label}</button>`;
  const opts = focusOptions(state);
  // one key for both topologies, so switching never changes the figure's height
  const key = `<span><i class="bgpx-k-line"></i>session; in the hierarchy, provider above customer</span><span><i class="bgpx-k-line bgpx-k-peer"></i>peering (hierarchy)</span>`;
  return `<figure class="bgpx" data-preset="${esc(p.id)}" data-event="${state.event}" data-mrai="${state.mrai}">
<form class="bgpx-controls" autocomplete="off">
<div class="bgpx-group" role="group" aria-label="Topology">${btn("pre-clique", "Full mesh", p.id === "clique")}${btn("pre-gao", "Hierarchy", p.id === "gao")}</div>
<div class="bgpx-group" role="group" aria-label="Event">${btn("ev-withdraw", "Withdraw", state.event === "withdraw")}${btn("ev-announce", "Announce", state.event === "announce")}</div>
<div class="bgpx-group" role="group" aria-label="MRAI">${btn("mrai-0", "MRAI 0 s", state.mrai === 0)}${btn("mrai-30", "MRAI 30 s", state.mrai === 30)}</div>
<button type="button" name="reseed" class="bgpx-reseed" disabled>New delays</button>
</form>
<div class="bgpx-chart" data-part="chart">${chart(state)}</div>
<div class="bgpx-steps">
<button type="button" name="first" aria-label="First event" disabled>⏮</button>
<button type="button" name="prev" aria-label="Previous event" disabled>◀</button>
<button type="button" name="next" aria-label="Next event" disabled>▶</button>
<button type="button" name="last" aria-label="Last event" disabled>⏭</button>
<output name="step">${stepLabel(state)}</output>
</div>
<p class="bgpx-tally" data-part="tally">${tally(state)}</p>
<p class="bgpx-narration" data-part="narration" aria-live="polite">${narration(state)}</p>
<div class="bgpx-decision">
<label class="bgpx-pick">Decision process at <select name="focus" disabled>${opts}</select></label>
<div data-part="table">${table(state)}</div>
</div>
<p class="bgpx-key">${key}<span><i class="bgpx-k-arrow bgpx-k-ann"></i>announcement in flight</span><span><i class="bgpx-k-arrow bgpx-k-wd"></i>withdrawal in flight</span><span><i class="bgpx-k-ring bgpx-k-now"></i>just updated</span><span><i class="bgpx-k-ring bgpx-k-held"></i>update held by MRAI</span></p>
</figure>`;
}

// Markup for the pipeline trace. The build renders step 1 of the preset run
// with the controls disabled; the client redraws the same parts from these
// functions after every step.

import { esc } from "../../shared/format";
import { DATA, display, narrate, parseCall, pidsOf, procName, replay, RUNS, stateLabel, type Obj, type Run, type RunKey, type Snapshot } from "./model";

export interface Props {
  run?: unknown;
}

export interface State {
  key: RunKey;
  run: Run;
  snaps: Snapshot[];
  pids: number[];
  step: number;
}

export const asRun = (r: unknown): RunKey => (r === "writer-first" ? "writer-first" : "reader-first");

export function initialState(props: Props = {}): State {
  return load(asRun(props.run), 0);
}

export function load(key: RunKey, step: number): State {
  const run = DATA.runs[key];
  const snaps = replay(run);
  return { key, run, snaps, pids: pidsOf(run), step: Math.min(step, run.steps.length - 1) };
}

export const RUN_LABEL: Record<RunKey, string> = {
  "reader-first": "wc reads first",
  "writer-first": "ls writes first",
};

/** Highest descriptor number used in the run, so every card has the same rows. */
const maxFd = (s: State) => Math.max(...s.snaps.flatMap((x) => x.procs.flatMap((p) => Object.keys(p.fds).map(Number))), 2);

/** Final program of each pid, for lane labels. */
const finalProg = (s: State, pid: number) => s.snaps[s.snaps.length - 1].procs.find((p) => p.pid === pid)!.prog;

/** Class and label markup for a descriptor's object; pipe ends get a shorter label on phones. */
function objLabel(o: Obj | undefined): [string, string] {
  if (!o) return ["plt-none", "·"];
  if (o.kind === "file") return ["plt-file", esc(o.name)];
  const end = o.kind === "r" ? "read" : "write";
  return [`plt-${o.kind}`, `<span class="plt-long">pipe ${end}</span><span class="plt-short">${end}</span>`];
}

const same = (a: Obj | undefined, b: Obj | undefined) => JSON.stringify(a) === JSON.stringify(b);

export function procs(s: State): string {
  const snap = s.snaps[s.step];
  const prev = s.step > 0 ? s.snaps[s.step - 1] : null;
  const actor = s.run.steps[s.step].pid;
  const top = maxFd(s);
  return s.pids
    .map((pid, k) => {
      const p = snap.procs.find((q) => q.pid === pid);
      if (!p) {
        return `<section class="plt-proc plt-absent" aria-label="Process not created yet"><div class="plt-ph"><b>${k === 0 ? "sh" : "child"}</b><span>&nbsp;</span></div><div class="plt-st">not forked yet</div><div class="plt-fds"></div></section>`;
      }
      const before = prev?.procs.find((q) => q.pid === pid);
      const rows: string[] = [];
      for (let fd = 0; fd <= top; fd++) {
        const [cls, text] = objLabel(p.fds[fd]);
        const changed = before ? !same(before.fds[fd], p.fds[fd]) : false;
        rows.push(`<div class="plt-fd ${cls}${changed ? " plt-chg" : ""}"><span class="plt-n">${fd}</span><span class="plt-o">${text}</span></div>`);
      }
      const st = p.state.startsWith("zombie") ? "plt-zombie" : p.state === "reaped" ? "plt-reaped" : p.state.startsWith("blocked") ? "plt-blocked" : "";
      const name = procName(snap, pid).replace(/ \d+$/, "");
      const nfd = Object.keys(p.fds).length;
      const label = `${name}, pid ${pid}, ${stateLabel(p.state)}; ${nfd} ${nfd === 1 ? "descriptor" : "descriptors"} open`;
      return `<section class="plt-proc ${st}${pid === actor ? " plt-actor" : ""}" aria-label="${esc(label)}"><div class="plt-ph"><b>${esc(name)}</b><span>${pid}</span></div><div class="plt-st">${esc(stateLabel(p.state))}</div><div class="plt-fds">${rows.join("")}</div></section>`;
    })
    .join("");
}

export function pipePanel(s: State): string {
  const snap = s.snaps[s.step];
  const q = snap.pipes[0];
  const chip = (list: [number, number][]) =>
    list.length ? list.map(([pid, fd]) => `<span class="plt-chip">${esc(procName(snap, pid))} fd ${fd}</span>`).join("") : `<span class="plt-chip plt-nochip">none</span>`;
  const free = q ? q.readers.length + q.writers.length === 0 : false;
  const bytes = !q ? "no pipe yet" : free ? "freed" : `${q.bytes.toLocaleString("en-US")} bytes`;
  return `<div class="plt-pcell"><span class="plt-pk">Pipe buffer</span><span class="plt-bytes">${bytes}</span></div>
<div class="plt-pcell plt-r"><span class="plt-pk">Read end held by</span><span class="plt-chips">${chip(q ? q.readers : [])}</span></div>
<div class="plt-pcell plt-w"><span class="plt-pk">Write end held by</span><span class="plt-chips">${chip(q ? q.writers : [])}</span></div>`;
}

const ms = (us: number) => (us / 1000).toFixed(3);

export function callLine(s: State): string {
  const st = s.run.steps[s.step];
  const before = s.step > 0 ? s.snaps[s.step - 1] : null;
  const prog = s.step === 0 ? "sh" : procName(before!, st.pid).replace(/ \d+$/, "");
  const phase = st.phase === "begin" ? "enters" : st.phase === "end" ? "returns from" : "";
  return `<span class="plt-t">${ms(st.t_us)} ms</span><span class="plt-who">${esc(prog)} ${st.pid}${phase ? ` ${phase}` : ""}</span><code>${esc(display(st.text))}</code>`;
}

const W = 600;
const LANE = 18;
const X0 = 30;
const X1 = 592;

/** Lanes per process: a dot per step, a bar while a read or wait4 is blocked. */
export function lanes(s: State): string {
  const steps = s.run.steps;
  const tmax = steps[steps.length - 1].t_us;
  const x = (t: number) => (X0 + ((X1 - X0) * t) / tmax).toFixed(1);
  const y = (pid: number) => 10 + LANE * s.pids.indexOf(pid);
  const H = 10 + LANE * s.pids.length + 14;
  const out: string[] = [];
  s.pids.forEach((pid) => {
    out.push(`<text class="plt-ll" x="0" y="${y(pid) + 4}">${esc(finalProg(s, pid))}</text><line class="plt-lane" x1="${X0}" x2="${X1}" y1="${y(pid)}" y2="${y(pid)}"/>`);
  });
  steps.forEach((st, i) => {
    if (st.phase === "begin") {
      const name = parseCall(st.text).name;
      const end = steps.findIndex((e, j) => j > i && e.pid === st.pid && e.phase === "end" && parseCall(e.text).name === name);
      if (end > 0) out.push(`<line class="plt-blk" x1="${x(st.t_us)}" x2="${x(steps[end].t_us)}" y1="${y(st.pid)}" y2="${y(st.pid)}"/>`);
    }
  });
  steps.forEach((st, i) => {
    if (i !== s.step) out.push(`<circle class="plt-dot${i < s.step ? " plt-past" : ""}" cx="${x(st.t_us)}" cy="${y(st.pid)}" r="3"/>`);
  });
  // The current call goes last, over any neighbours it shares pixels with,
  // with a cursor across all lanes so it stays findable where calls crowd.
  const cur = steps[s.step];
  out.push(`<line class="plt-cursor" x1="${x(cur.t_us)}" x2="${x(cur.t_us)}" y1="2" y2="${10 + LANE * (s.pids.length - 1) + 8}"/>`);
  out.push(`<circle class="plt-dot plt-cur" cx="${x(cur.t_us)}" cy="${y(cur.pid)}" r="5"/>`);
  const ticks = [0, tmax / 2, tmax].map((t) => `<text class="plt-tick" x="${x(t)}" y="${H - 2}" text-anchor="${t === 0 ? "start" : t === tmax ? "end" : "middle"}">${(t / 1000).toFixed(1)} ms</text>`);
  const aria = `Timeline of ${steps.length} system calls over ${(tmax / 1000).toFixed(1)} ms; the current call, number ${s.step + 1}, is by pid ${steps[s.step].pid}.`;
  return `<svg class="plt-svg" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(aria)}">${out.join("")}${ticks.join("")}</svg>`;
}

/** Key for the timeline; each swatch is drawn with the timeline's own classes. */
function legend(): string {
  const dot = (cls: string, r: number) => `<svg class="plt-key" viewBox="0 0 14 14" aria-hidden="true"><circle class="plt-dot${cls}" cx="7" cy="7" r="${r}"/></svg>`;
  const seg = `<svg class="plt-key plt-key-wide" viewBox="0 0 22 14" aria-hidden="true"><line class="plt-blk" x1="1" x2="21" y1="7" y2="7"/></svg>`;
  return `<ul class="plt-legend"><li>${dot(" plt-cur", 5)}current call</li><li>${dot(" plt-past", 3)}earlier call</li><li>${dot("", 3)}later call</li><li>${seg}blocked in read or wait4</li></ul>`;
}

export function narration(s: State): string {
  return narrate(s.run, s.snaps, s.step);
}

export const stepLabel = (s: State) => `call ${s.step + 1} / ${s.run.steps.length}`;

export function render(props: Props = {}): string {
  const s = initialState(props);
  const n = s.run.steps.length;
  const runs = RUNS.map((k) => `<button type="button" name="run-${k}" aria-pressed="${k === s.key}" disabled>${RUN_LABEL[k]}</button>`).join("");
  return `<figure class="plt" data-run="${s.key}">
<div class="plt-runs" role="group" aria-label="Recorded run">${runs}</div>
<div class="plt-procs" data-part="procs">${procs(s)}</div>
<div class="plt-pipe" data-part="pipe" role="group" aria-label="Pipe">${pipePanel(s)}</div>
<div class="plt-call" data-part="call">${callLine(s)}</div>
<p class="plt-narr" data-part="narr" aria-live="polite">${esc(narration(s))}</p>
<div class="plt-chart" data-part="lanes">${lanes(s)}</div>
${legend()}
<div class="plt-steps">
<button type="button" name="first" aria-label="First call" disabled>⏮</button>
<button type="button" name="prev" aria-label="Previous call" disabled>◀</button>
<button type="button" name="next" aria-label="Next call" disabled>▶</button>
<button type="button" name="last" aria-label="Last call" disabled>⏭</button>
<output name="step">${stepLabel(s)}</output>
<label class="plt-scrub"><span class="plt-sr">Call</span><input type="range" name="scrub" min="0" max="${n - 1}" value="0" step="1" aria-valuetext="${esc(stepLabel(s))}" disabled></label>
</div>
<figcaption>Replay of the system calls dash made for <code>ls /etc | wc -l</code>, recorded with <code>strace -f -y</code> on Linux 6.18; the descriptor tables and the pipe are computed by applying each call in order. Times are from the trace; strace stops each process at every call, and the traced command took a median 13.7 ms against 2.2 ms without it. The two buttons switch between two of the ${DATA.summary.runs} recorded runs, one of each kind.</figcaption>
</figure>`;
}

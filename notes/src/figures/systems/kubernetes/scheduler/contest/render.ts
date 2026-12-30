// Markup for the figure: the fourteen pods, and the eight nodes drawn to scale,
// one CPU as wide as 4 GiB. It opens on the recorded spreading run, and the
// same markup is on the page before the script runs.

import { board, canAsk, current, finished, isReader, placed, start, type Game } from "./game.ts";
import { ARRIVAL, EXISTING, HUGE, NODES, PODS, before, decide, free, freeCpu, nodesUsed, refusals, type Decision, type Marks, type Node, type Places, type Pod, type Reason } from "./model.ts";

/** Width in CPUs: a node is as wide as its larger side. */
export const wide = (n: Node): number => Math.max(n.cpu / 1000, n.mem / 4096);
const cpu = (m: number): string => `${m / 1000}`;
const gib = (m: number): string => `${Math.round((m / 1024) * 10) / 10}`;
const s = (n: number, word: string): string => `${n} ${word}${n === 1 ? "" : "s"}`;
export const asks = (p: Pod): string => (p.bare ? "no requests" : `${cpu(p.cpu)} CPU, ${gib(p.mem)} GiB`);

const inWords = (p: Pod): string => (p.bare ? "nothing" : `${cpu(p.cpu)} CPU and ${gib(p.mem)} GiB`);

const NOTE: Record<string, string> = { "gpu-a": "taint: GPU pods only", "spot-c": "taint: avoid if possible", "cordoned-b": "cordoned" };
const WISH: Record<string, string> = { "gpu-1": "GPU nodes only", "spot-1": "prefers spot", "zonec-1": "prefers zone c" };
const NO: Record<Reason, string> = { cordoned: "cordoned", taint: "taint", label: "no such label", cpu: "too few CPUs", memory: "too little memory" };

export function decision(g: Game): Decision | null {
  if (isReader(g) || g.step === null) return null;
  return decide(PODS[g.replay.order[g.step]], board(g), g.replay.strategy);
}

function pieces(n: Node, places: Places, what: "cpu" | "mem"): string {
  const whole = n[what];
  const w = (x: number) => `width:${((100 * x) / whole).toFixed(3)}%`;
  const old = EXISTING.filter((e) => e.node === n.name).map((e) => `<i class="pc-old" style="${w(e[what])}"></i>`);
  const pods = PODS.map((p, i) => {
    if (places[i] !== n.name || !p[what]) return "";
    return `<i class="pc-pod" style="${w(p[what])}" title="${p.name}: ${asks(p)}">${what === "cpu" && p.cpu >= 1000 ? `<b${p.cpu < 2000 ? ' class="pc-narrow"' : ""}>${p.name}</b>` : ""}</i>`;
  });
  return old.join("") + pods.join("");
}

/** Where the pod in hand would go on this node, shown while the node is pointed at. */
function ghost(n: Node, p: Pod | null, what: "cpu" | "mem"): string {
  return p && p[what] ? `<i class="pc-ghost" style="width:${((100 * p[what]) / n[what]).toFixed(3)}%"></i>` : "";
}

export function nodeHtml(g: Game, n: Node): string {
  const places = board(g);
  const left = free(n.name, places);
  const i = current(g);
  const pod = i === null ? null : PODS[i];
  const d = decision(g);
  const no = pod && (d || g.refused?.node === n.name) ? refusals(pod, n, places) : [];
  let flag = "";
  if (d) flag = d.marks[n.name] ? `<strong class="pc-mark">${d.marks[n.name].total}</strong>` : no.length ? `<em class="pc-no">${NO[no[0]]}</em>` : `<strong class="pc-mark">only one</strong>`;
  else if (g.refused?.node === n.name) flag = `<em class="pc-no">${NO[g.refused.why[0]]}</em>`;
  const fitsHere = isReader(g) && pod !== null && !refusals(pod, n, places).length;
  const track = (what: "cpu" | "mem") =>
    `<span class="pc-track pc-${what}" style="width:${((100 * (what === "cpu" ? n.cpu / 1000 : n.mem / 4096)) / wide(n)).toFixed(3)}%">${pieces(n, places, what)}${fitsHere ? ghost(n, pod, what) : ""}</span>`;
  return `<span class="pc-head"><span class="pc-name">${n.name}</span>${flag}</span>
<span class="pc-free"><span>${cpu(left.cpu)} CPU, ${gib(left.mem)} GiB</span>${NOTE[n.name] && no[0] !== "taint" && no[0] !== "cordoned" ? ` <span class="pc-note">${NOTE[n.name]}</span>` : ""}</span>
${track("cpu")}${track("mem")}`;
}

export function nodeLabel(g: Game, n: Node): string {
  const places = board(g);
  const left = free(n.name, places);
  const on = PODS.filter((_, i) => places[i] === n.name).map((p) => p.name);
  const mark = decision(g)?.marks[n.name];
  return [
    `${n.name}: free ${cpu(left.cpu)} of ${cpu(n.cpu)} CPU and ${gib(left.mem)} of ${gib(n.mem)} GiB`,
    NOTE[n.name] ?? "",
    on.length ? `holds ${on.join(", ")}` : "",
    mark ? `total score ${mark.total}` : "",
  ].filter(Boolean).join("; ");
}

/** Whether a press on the node does anything. */
export const pressable = (g: Game, n: Node): boolean => isReader(g) || canAsk(g, n.name);

/** The node that gets a coloured edge: the one chosen at the step shown. */
export function chosen(g: Game): string | null {
  return isReader(g) || g.step === null ? null : (g.replay.places[g.replay.order[g.step]] ?? null);
}

export interface Chip { pod: number; html: string; state: "next" | "later" | "on" | "waits" | "tray"; press: boolean; label: string }

export function chips(g: Game): Chip[] {
  const order = isReader(g) ? PODS.map((_, i) => i) : g.replay.order;
  const places = isReader(g) ? g.mine[g.view] : g.replay.places;
  const now = current(g);
  return order.map((i) => {
    const p = PODS[i];
    const at = places[i];
    const hidden = g.view === "arrive" && at === undefined && i !== now;
    const state = i === now ? "next" : hidden ? "later" : at ? "on" : at === null ? "waits" : "tray";
    const where = at ? at : at === null ? "waits" : WISH[p.name] ?? "";
    const html = hidden ? `<b>?</b><span>not arrived</span>` : `<b>${p.name}</b><span>${asks(p)}</span><span class="pc-at">${where}</span>`;
    return { pod: i, html, state, press: g.view !== "arrive" || i === now, label: hidden ? "A pod that has not arrived" : `${p.name}, ${asks(p)}${WISH[p.name] ? `, ${WISH[p.name]}` : ""}${at ? `, on ${at}` : at === null ? ", waiting" : ""}` };
  });
}

const PART: [keyof Marks, string][] = [["taint", "taints"], ["affinity", "preference"], ["room", "room"], ["balance", "balance"], ["image", "image"]];
const sum = (g: Game, m: Marks): string => PART.filter(([k]) => m[k] !== undefined && (k !== "image" || m.image)).map(([k, word]) => `${k === "room" && g.replay.strategy === "MostAllocated" ? "fullness" : word} ${m[k]}`).join(" + ");

function replayText(g: Game): string {
  const { recorded, order, places, moved } = g.replay;
  const source = recorded ? `<span class="pc-src">Recorded run.</span>` : `<span class="pc-src">Computed, not recorded: huge-1 arrives ${ORDINAL[moved!]}.</span>`;
  if (g.step === null) {
    const waits = PODS.filter((_, i) => places[i] === null).map((p) => p.name);
    const at = waits.length ? order.indexOf(HUGE) : -1;
    const room = at < 0 ? 0 : freeCpu(PODS.map((_, i) => (order.indexOf(i) < at ? places[i] : undefined)));
    return `${source} <b>${placed(places)} of 14</b> placed, on ${nodesUsed(places)} nodes.${waits.length ? ` ${waits[0]} waits: the six nodes that it was allowed to use had ${cpu(room)} CPUs free in total, but none had the 10 it asks for.` : ""} Press a pod to see its scores.`;
  }
  const i = order[g.step];
  const d = decision(g)!;
  const p = PODS[i];
  if (!d.feasible.length) return `${source} <b>${p.name}</b> asks for ${inWords(p)}. No node can take it, so none is scored and it waits.`;
  if (d.feasible.length === 1) return `${source} <b>${p.name}</b> can only go to ${d.feasible[0]}, so no node is scored.`;
  const win = places[i]!;
  const next = d.feasible.filter((n) => n !== win).sort((a, b) => d.marks[b].total - d.marks[a].total)[0];
  const line = (n: string) => `${n}: ${d.marks[n].total} = ${sum(g, d.marks[n])}`;
  const other = g.asked && g.asked !== win ? g.asked : next;
  const how = d.marks[other].total === d.marks[win].total ? "Tied with it is" : other === next ? "Next is" : "Behind it is";
  return `${source} <b>${p.name}</b> goes to ${line(win)}. ${how} ${line(other)}.${g.asked ? "" : " Press a node to compare it."}`;
}

const ORDINAL: Record<number, string> = { 1: "first", 6: "sixth", 7: "seventh", 8: "eighth" };

export function statusHtml(g: Game): string {
  if (!isReader(g)) return replayText(g);
  const places = g.mine[g.view];
  const i = current(g);
  const waits = places.map((p, k) => (p === null ? k : -1)).filter((k) => k >= 0);
  if (finished(g)) {
    if (!waits.length) return `<b>All 14 placed.</b> ${g.view === "arrive" ? "Given the same order, the real scheduler placed 13." : "The real scheduler, which placed them in arrival order, placed 13."}`;
    const then = freeCpu(before(places, ARRIVAL, waits[0]));
    return `<b>You placed ${placed(places)} of 14.</b> ${waits.map((k) => PODS[k].name).join(" and ")} fits on no node, although ${cpu(then)} CPUs were free on the six open nodes. ${waits.length === 1 && waits[0] === HUGE ? "The real scheduler also left it waiting." : "The real scheduler placed 13."}`;
  }
  if (g.refused) {
    const p = PODS[g.refused.pod];
    const why: Record<Reason, string> = {
      cordoned: "is cordoned: it takes no new pods",
      taint: `has a taint that ${p.name} doesn't tolerate`,
      label: `lacks the label ${p.name} requires`,
      cpu: `has too few CPUs left for ${p.name}, which asks for ${cpu(p.cpu)}`,
      memory: `has too little memory left for ${p.name}, which asks for ${gib(p.mem)} GiB`,
    };
    return `${g.refused.node} ${why[g.refused.why[0]]}.`;
  }
  if (i === null) return `${s(PODS.length - placed(places), "pod")} to place. Press a pod, then a node. Press a placed pod to take it back.`;
  const p = PODS[i];
  const wish = WISH[p.name] ? ` (${WISH[p.name]})` : "";
  const lost = g.view === "arrive" ? waits.filter((k) => k === i - 1).map((k) => `<span class="pc-no">${PODS[k].name} asked for ${inWords(PODS[k])} and fits on no node, so it waits.</span> `).join("") : "";
  return `${lost}<b>${p.name}</b> asks for ${inWords(p)}${wish}. Press a node to place it.`;
}

export const VIEWS: [Game["view"], string][] = [["least", "Scheduler, spreading"], ["most", "Scheduler, packing"], ["arrive", "By hand, in order"], ["all", "By hand, any order"]];

export function chipHtml(c: Chip): string {
  return `<button type="button" class="pc-chip pc-${c.state}" data-pod="${c.pod}" aria-label="${c.label}" disabled>${c.html}</button>`;
}

export function render(): string {
  const g = start("least");
  return `<div class="pc-views" role="radiogroup" aria-label="Who places the pods">${VIEWS.map(([v, name]) => `<label><input type="radio" name="pc-view" value="${v}"${v === g.view ? " checked" : ""} disabled><span>${name}</span></label>`).join("")}</div>
<div class="pc-chips" data-part="chips" role="group" aria-label="The fourteen pods">${chips(g).map(chipHtml).join("")}</div>
<p class="pc-status"><span data-part="status" aria-live="polite">${statusHtml(g).replace(/ Press a pod.*$/, "")}</span> <button type="button" name="again" hidden>Start again</button></p>
<div class="pc-nodes" data-part="nodes" role="group" aria-label="The eight nodes">${NODES.map((n) => `<button type="button" class="pc-node" data-node="${n.name}" style="--w:${wide(n)}" aria-label="${nodeLabel(g, n)}" disabled>${nodeHtml(g, n)}</button>`).join("")}</div>
<p class="pc-key">Each node shows its CPU above and its memory below, to scale, and what is still free. <i class="pc-old"></i> was taken before the first pod arrived.</p>`;
}

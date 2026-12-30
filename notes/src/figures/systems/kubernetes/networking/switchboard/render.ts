// Markup for the switchboard: clients left, pods right, one line for each open connection.

import { CLIENTS, MAX_PODS, RUNS, address, load, opening, type State } from "./model.ts";

const plural = (n: number, word: string): string => `${n} ${word}${n === 1 ? "" : "s"}`;

export function linesHtml(s: State): string {
  const paths = s.conns.map((id, c) => {
    if (id === null) return "";
    const at = s.pods.findIndex((p) => p.id === id);
    const y = ((c + 0.5) / CLIENTS) * 100;
    const z = ((at + 0.5) / s.pods.length) * 100;
    const kind = `${s.pods[at].listed ? "" : " sb-stale"}${s.moved.includes(c) ? " sb-new" : ""}`;
    return `<path class="sb-line${kind}" fill="none" stroke="currentColor" d="M0 ${y.toFixed(1)}C45 ${y.toFixed(1)} 55 ${z.toFixed(1)} 100 ${z.toFixed(1)}"/>`;
  });
  return `<svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">${paths.join("")}</svg>`;
}

export const clientsHtml = (s: State): string => s.conns.map((id, c) => `<li${id === null ? ' class="sb-none"' : ""}><span>${c + 1}</span></li>`).join("");

export function podsHtml(s: State, live: boolean): string {
  const n = s.pods.filter((p) => p.listed).length;
  const off = live ? "" : " disabled";
  return s.pods
    .map((p) => {
      const k = load(s, p.id);
      const a = address(p.id);
      return `<li class="sb-pod${p.listed ? "" : " sb-out"}"><div class="sb-what"><b>${a}</b> <span class="sb-odds">${p.listed ? (n === 1 ? "the only pod in the rules" : `in the rules, 1 in ${n}`) : "not in the rules"}</span><div class="sb-load"><span class="sb-dots" aria-hidden="true">${"<i></i>".repeat(k)}</span>${k ? plural(k, "connection") : "idle"}</div></div><div class="sb-do"><button type="button" data-do="${p.listed ? "out" : "in"}" data-id="${p.id}" aria-label="${p.listed ? `Take ${a} out of the rules` : `Put ${a} back in the rules`}"${off}>${p.listed ? "take out" : "put back"}</button><button type="button" data-do="delete" data-id="${p.id}" aria-label="Delete ${a}"${off}>delete</button></div></li>`;
    })
    .join("");
}

/** What the last action did to the two stores. */
export const saidHtml = (what: string, s: State): string => {
  const none = s.conns.filter((c) => c === null).length;
  return `${what} <b>${s.moved.length} of ${CLIENTS}</b> connections ${s.moved.length ? "are new" : "moved"}.${none ? ` ${plural(none, "client")} can't connect.` : ""}`;
};

/** After a rolling update: this run's loads beside the average of many, in the order the pods started. */
export const rolledHtml = (s: State, average: number[]): string => {
  const got = s.pods.map((p) => p.id).sort((a, b) => a - b).map((id) => load(s, id));
  return `The update is done. In starting order, the pods have <b>${got.join(", ")}</b> connections. Averaged over ${RUNS.toLocaleString("en-US")} such updates: <b>${average.map((x) => x.toFixed(1)).join(", ")}</b>.`;
};

export function render(): string {
  const s = opening();
  return `<div class="sb-board"><p class="sb-head">Clients</p><p class="sb-head sb-mid">Open connections</p><p class="sb-head">Pods</p>
<ol class="sb-clients" data-part="clients">${clientsHtml(s)}</ol><div class="sb-lines" data-part="lines">${linesHtml(s)}</div><ul class="sb-pods" data-part="pods">${podsHtml(s, false)}</ul></div>
<div class="sb-acts"><button type="button" data-do="add" disabled>Add a pod</button><button type="button" data-do="reconnect" disabled>Reconnect every client</button><button type="button" data-do="roll" disabled>Rolling update</button></div>
<p class="sb-said" data-part="said" aria-live="polite">${saidHtml(`${address(2)} was taken out of the rules.`, s)}</p>
<p class="sb-note">A simulation with twelve clients and at most ${MAX_PODS} pods. New connections are assigned by the rules kube-proxy writes.</p>`;
}

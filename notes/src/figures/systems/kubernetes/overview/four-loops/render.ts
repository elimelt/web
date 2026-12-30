// Markup for the four loops: a switch per component, and the stored records.
// A field has the line of the component that writes it, dashed while that
// component still has something to write there.

import { esc } from "#lib/format.ts";
import { WHO, active, apply, podName, settle, summary, undone, type Image, type Pod, type Records, type Who, type Write } from "./model.ts";

const NAME: Record<Who, string> = { deployment: "Deployment controller", replicaset: "ReplicaSet controller", scheduler: "Scheduler", kubelet: "Kubelet on node-1" };
const RULE: Record<Who, string> = {
  deployment: "keeps a ReplicaSet for the image asked for, and moves the replicas to it",
  replicaset: "keeps as many pods as each ReplicaSet asks for",
  scheduler: "writes a node into each pod that has none",
  kubelet: "runs the pods that name its node, and reports on them",
};
export const IMAGES: Image[] = ["v1", "v2"];
export const MOST = 5;

export const start = (): Records => {
  const s = apply();
  settle(s, new Set(WHO.filter((w) => w !== "scheduler")));
  return s;
};

export type Owed = Map<string, Who>;
export function owed(s: Records): Owed {
  const out: Owed = new Map();
  for (const who of WHO) for (const w of undone(s, who)) for (const at of w.at.split(" ")) out.set(at, who);
  return out;
}

const field = (at: string, by: Who, text: string | number, owe: Owed): string => {
  const late = owe.get(at);
  return `<span class="fl-f${late ? " fl-owed" : ""}" data-by="${late ?? by}" data-at="${at}">${text}</span>`;
};

export const nowText = (on: boolean, writes: Write[], did?: Write): string => (writes.length ? (on ? (did?.did ?? "") : `not done: ${summary(writes)}`) : on ? (did?.did ?? "nothing to do") : "nothing left undone");

export const statusHtml = (s: Records, owe: Owed): string => `observedGeneration ${field("seen", "deployment", s.seen || "none", owe)}<span class="fl-gap"></span> ready ${field("ready", "deployment", s.ready, owe)}`;

export function setHtml(s: Records, image: Image, owe: Owed): string {
  const r = s.sets.find((x) => x.image === image);
  if (!r) return owe.has(`want-${image}`) ? field(`want-${image}`, "deployment", "not created", owe) : '<span class="fl-none">none</span>';
  return `replicas ${field(`want-${image}`, "deployment", r.want, owe)}<span class="fl-gap"></span> ready ${field(`count-${image}`, "replicaset", r.ready, owe)}`;
}

/** One pod's cells; the button beside them is made once and kept. */
export function podHtml(p: Pod, owe: Owed): string {
  const state = p.stopping ? "stopping" : p.ready ? "Ready" : p.node ? "not started" : "Pending";
  const cell = p.node || p.stopping ? field(`state-${p.id}`, "kubelet", state, owe) : owe.has(`state-${p.id}`) ? field(`state-${p.id}`, "replicaset", state, owe) : `<span class="fl-none">${state}</span>`;
  return `${field(`pod-${p.id}`, "replicaset", podName(p.id), owe)}${field(`node-${p.id}`, "scheduler", p.node || "no node", owe)}${cell}`;
}

export const podItem = (p: Pod, owe: Owed, live: boolean): string =>
  `<li data-id="${p.id}"><span class="fl-pod">${podHtml(p, owe)}</span><button type="button" class="fl-x" data-delete="${p.id}" aria-label="Delete pod ${podName(p.id)}" title="Delete pod ${podName(p.id)}"${live ? "" : " disabled"}>×</button></li>`;

/** The pods a ReplicaSet still lacks. */
export function lackHtml(s: Records, image: Image): string {
  const n = (s.sets.find((r) => r.image === image)?.want ?? 0) - active(s, image).length;
  return n > 0 ? `<span class="fl-f fl-owed" data-by="replicaset">${n} pod${n === 1 ? "" : "s"} missing</span>` : "";
}

export const spoken = (s: Records): string => IMAGES.map((v) => [v, active(s, v)] as const).filter(([, p]) => p.length).map(([v, p]) => `web-${v}: ${p.length} pod${p.length === 1 ? "" : "s"}, ${p.filter((x) => x.ready).length} Ready`).join("; ");

export function render(): string {
  const s = start();
  const owe = owed(s);
  const actor = (who: Who) => {
    const on = who !== "scheduler";
    return `<li class="fl-actor" data-who="${who}"><button type="button" role="switch" aria-checked="${on}" disabled><span class="fl-knob" aria-hidden="true"></span><span class="fl-name">${NAME[who]}</span></button>
<span class="fl-rule">${esc(RULE[who])}</span><span class="fl-now" data-now="${who}">${nowText(on, undone(s, who))}</span></li>`;
  };
  return `<ul class="fl-actors">${WHO.map(actor).join("")}</ul>
<div class="fl-store">
<p class="fl-cap">Stored in the API server</p>
<div class="fl-dep"><p><b>Deployment web</b><span class="fl-gen">generation <span data-part="generation">${s.generation}</span></span></p>
<p class="fl-line"><span class="fl-half">spec</span><span class="fl-spec"><span role="group" aria-label="Image">image ${IMAGES.map((v) => `<button type="button" class="fl-b" data-image="${v}" aria-pressed="${v === s.image}" disabled>${v}</button>`).join("")}</span>
<span role="group" aria-label="Replicas">replicas <button type="button" class="fl-b" data-step="-1" aria-label="One replica fewer" disabled>−</button><span class="fl-n" data-part="replicas">${s.replicas}</span><button type="button" class="fl-b" data-step="1" aria-label="One replica more" disabled>+</button></span></span></p>
<p class="fl-line"><span class="fl-half">status</span><span data-part="status">${statusHtml(s, owe)}</span></p></div>
<div class="fl-sets">${IMAGES.map((v) => `<div><p><b>ReplicaSet web-${v}</b></p><p class="fl-size" data-set="${v}">${setHtml(s, v, owe)}</p><ul class="fl-pods" data-pods="${v}" aria-label="Pods of web-${v}">${s.pods.filter((p) => p.image === v).map((p) => podItem(p, owe, false)).join("")}</ul><p class="fl-lack" data-lack="${v}">${lackHtml(s, v)}</p></div>`).join("")}</div>
</div>
<p class="fl-key"><span class="fl-f" data-by="any">Underlined</span> in the colour of the component that wrote it; <span class="fl-f fl-owed" data-by="any">dashed</span> where that component has yet to write. A model of the real rules, one write at a time and without their delays.</p>
<p class="fl-say" data-part="say" aria-live="polite"></p>`;
}

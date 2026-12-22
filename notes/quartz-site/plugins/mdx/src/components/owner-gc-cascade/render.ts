// Markup for the owner-gc-cascade figure: the ownership tree on the left and
// the API requests the deletion produces, in order, on the right. The build
// renders the tree after a foreground deletion of the current ReplicaSet, so
// the page shows a finished figure before any script runs; client.ts redraws
// the same parts from these functions as the reader deletes objects.

import { esc } from "../../shared/format";
import { act, CUSTOM, FG, initialObjs, newSim, ORPHAN, ref, stuck, type Event, type Obj, type Objs, type Policy, type Sim } from "./model";

export const W = 340;
export const H = 290;
const BOX_H = 40;

/** Where each object of the starting tree is drawn, and how wide its box is. */
export const LAYOUT: Record<string, { x: number; y: number; w: number }> = {
  d: { x: 170, y: 30, w: 124 },
  r1: { x: 110, y: 122, w: 116 },
  r2: { x: 262, y: 122, w: 116 },
  p1: { x: 40, y: 218, w: 74 },
  p2: { x: 118, y: 218, w: 74 },
  p3: { x: 196, y: 218, w: 74 },
};
const PARENT: Record<string, string> = Object.fromEntries(
  Object.values(initialObjs())
    .filter((o) => o.owner)
    .map((o) => [o.id, o.owner!]),
);

export const POLICIES: Policy[] = ["Background", "Foreground", "Orphan"];

export function initialSim(preset = "foreground-rs"): Sim {
  if (preset === "fresh") return newSim();
  return act(newSim(), { type: "delete", id: "r1", policy: "Foreground" });
}

const FIN_SHORT: Record<string, string> = { [FG]: "fg", [ORPHAN]: "orphan", [CUSTOM]: "drain" };

function removedAt(log: Event[], id: string, upTo: number): number | null {
  for (let i = 0; i < upTo; i++) if (log[i].verb === "removed" && log[i].target === id) return log[i].n;
  return null;
}

export interface View {
  sim: Sim;
  /** Show the objects as they were after event n (1-based), or the latest when null. */
  at: number | null;
  selected: string | null;
}

export function svg(view: View, interactive = true): string {
  const { sim } = view;
  const upTo = view.at ?? sim.log.length;
  const objs: Objs = view.at ? sim.log[view.at - 1].after : sim.objs;
  const parts: string[] = [];
  const tab = interactive ? ` tabindex="0"` : "";

  // Edges, with the blockOwnerDeletion badge at the middle of each live reference.
  for (const [child, parent] of Object.entries(PARENT)) {
    const c = objs[child];
    const p = objs[parent];
    const a = LAYOUT[parent];
    const b = LAYOUT[child];
    const x1 = a.x;
    const y1 = a.y + BOX_H / 2;
    const x2 = b.x;
    const y2 = b.y - BOX_H / 2;
    const linked = c.owner === parent && !c.gone && !p.gone;
    const orphaned = !c.gone && c.owner !== parent;
    const cls = linked ? "ogc-edge" : orphaned ? "ogc-edge ogc-cut" : "ogc-edge ogc-dead";
    parts.push(`<line class="${cls}" x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}"/>`);
    const mx = (x1 + x2) / 2;
    const my = (y1 + y2) / 2;
    if (linked) {
      parts.push(
        `<g class="ogc-block${c.block ? " ogc-on" : ""}" role="switch" aria-checked="${c.block}"${tab} data-id="${child}" aria-label="${esc(`blockOwnerDeletion on ${ref(c)}`)}">` +
          `<rect x="${mx - 20}" y="${my - 8}" width="40" height="16" rx="8"/><text x="${mx}" y="${my + 3.5}" text-anchor="middle">block</text></g>`,
      );
    } else if (orphaned) {
      parts.push(`<text class="ogc-cutlabel" x="${mx}" y="${my + 3}" text-anchor="middle">ref removed</text>`);
    }
  }

  // Objects.
  for (const [id, pos] of Object.entries(LAYOUT)) {
    const o = objs[id];
    const gone = removedAt(sim.log, id, upTo);
    const state = o.gone ? `removed at ${gone ?? "?"}` : o.deleting ? "terminating" : o.kind;
    const cls = `ogc-obj${o.gone ? " ogc-gone" : o.deleting ? " ogc-term" : ""}${view.selected === id && !view.at ? " ogc-sel" : ""}`;
    const fins = o.finalizers.map((f) => FIN_SHORT[f] ?? f).join(" ");
    const label = `${ref(o)}: ${state}${o.finalizers.length ? `, finalizers ${o.finalizers.join(", ")}` : ""}`;
    const canPick = !o.gone && !o.deleting;
    parts.push(
      `<g class="${cls}" data-id="${id}"${canPick ? `${tab} role="button" aria-label="${esc(`${label}. Press to delete it.`)}"` : ` aria-label="${esc(label)}"`}>` +
        `<rect x="${pos.x - pos.w / 2}" y="${pos.y - BOX_H / 2}" width="${pos.w}" height="${BOX_H}" rx="6"/>` +
        `<text class="ogc-name" x="${pos.x}" y="${pos.y - 3}" text-anchor="middle">${esc(o.name)}</text>` +
        `<text class="ogc-state" x="${pos.x}" y="${pos.y + 12}" text-anchor="middle">${esc(state)}</text>` +
        (fins && !o.gone ? `<text class="ogc-fins" x="${pos.x + pos.w / 2 - 3}" y="${pos.y - BOX_H / 2 - 3}" text-anchor="end">${esc(fins)}</text>` : "") +
        `</g>`,
    );
    if (o.kind === "Pod" && !o.gone) {
      const has = o.finalizers.includes(CUSTOM);
      const can = has || !o.deleting;
      parts.push(
        `<g class="ogc-fin${has ? " ogc-on" : ""}${can ? "" : " ogc-off"}" role="switch" aria-checked="${has}"${can ? tab : ""} data-id="${id}" aria-label="${esc(`finalizer ${CUSTOM} on ${ref(o)}`)}">` +
          `<rect x="${pos.x - 28}" y="${pos.y + BOX_H / 2 + 5}" width="56" height="16" rx="8"/>` +
          `<text x="${pos.x}" y="${pos.y + BOX_H / 2 + 16.5}" text-anchor="middle">${has ? "drain ✓" : "+ drain"}</text></g>`,
      );
    }
  }

  // Policy choices beside the selected object.
  if (view.selected && !view.at && interactive) {
    const pos = LAYOUT[view.selected];
    const bw = 70;
    const total = bw * 3 + 8;
    const left = Math.min(W - total - 2, Math.max(2, pos.x - total / 2));
    const top = pos.y + BOX_H / 2 + 4;
    parts.push(`<g class="ogc-menu"><rect class="ogc-menubg" x="${left - 3}" y="${top - 3}" width="${total + 6}" height="28" rx="6"/>`);
    POLICIES.forEach((p, i) => {
      const x = left + i * (bw + 4);
      parts.push(
        `<g class="ogc-pol" role="button" tabindex="0" data-policy="${p}" aria-label="${esc(`Delete ${ref(sim.objs[view.selected!])} with propagationPolicy ${p}`)}">` +
          `<rect x="${x}" y="${top}" width="${bw}" height="22" rx="5"/><text x="${x + bw / 2}" y="${top + 15}" text-anchor="middle">${p}</text></g>`,
      );
    });
    parts.push(`</g>`);
  }

  return `<svg class="ogc-svg" viewBox="0 0 ${W} ${H}" role="group" aria-label="Ownership tree: a Deployment, two ReplicaSets and three pods">${parts.join("")}</svg>`;
}

const ACTOR: Record<Event["actor"], string> = { you: "you", apiserver: "API", gc: "GC" };

export function log(sim: Sim, at: number | null, interactive = true): string {
  if (!sim.log.length) return `<li class="ogc-empty">No requests yet.</li>`;
  const dis = interactive ? "" : " disabled";
  return sim.log
    .map((e) => {
      const write = e.verb !== "GET";
      const cls = `ogc-ev ogc-${e.actor}${write ? " ogc-write" : ""}${at === e.n ? " ogc-at" : ""}`;
      return `<li class="${cls}"><button type="button" name="at" value="${e.n}"${dis}><span class="ogc-n">${e.n}</span><span class="ogc-who">${ACTOR[e.actor]}</span><span class="ogc-what">${esc(e.text)}</span></button></li>`;
    })
    .join("");
}

export function tally(sim: Sim): string {
  const counts: Record<string, number> = {};
  for (const e of sim.log) if (e.verb !== "removed" && e.verb !== "marked" && e.actor === "gc") counts[e.verb] = (counts[e.verb] ?? 0) + 1;
  const total = Object.values(counts).reduce((a, b) => a + b, 0);
  if (!total) return "The collector has sent no requests.";
  return `The collector sent ${total} requests: ${Object.entries(counts)
    .map(([v, n]) => `${n} ${v}`)
    .join(", ")}.`;
}

export function summary(sim: Sim): string {
  const s = stuck(sim);
  const left = Object.values(sim.objs).filter((o: Obj) => !o.gone);
  if (s.length) {
    const parts = s
      .filter((x) => x.on.length || sim.objs[x.id].finalizers.includes(CUSTOM))
      .map((x) => {
        const o = sim.objs[x.id];
        if (x.on.length) return `${ref(o)} is terminating, held by its blocking dependent${x.on.length > 1 ? "s" : ""} ${x.on.map((d) => ref(sim.objs[d])).join(", ")}`;
        return `${ref(o)} is terminating until its ${CUSTOM} finalizer is removed`;
      });
    return `${parts.join("; ")}. ${tally(sim)}`;
  }
  const kept = left.length ? `Left: ${left.map(ref).join(", ")}.` : "Nothing is left.";
  return `${kept} ${tally(sim)}`;
}

export function render(props: { preset?: string } = {}): string {
  const sim = initialSim(props.preset);
  const view: View = { sim, at: null, selected: null };
  return (
    `<figure class="owner-gc-cascade" data-preset="${esc(props.preset ?? "foreground-rs")}">` +
    `<div class="ogc-body">` +
    `<div class="ogc-tree"><div data-part="tree">${svg(view, false)}</div>` +
    `<div class="ogc-actions"><button type="button" name="reset" disabled>Reset tree</button></div></div>` +
    `<div class="ogc-axis"><p class="ogc-axtitle">API writes and reads, in order</p><ol class="ogc-log" data-part="log">${log(sim, null, false)}</ol></div>` +
    `</div>` +
    `<p class="ogc-summary" data-part="summary" aria-live="polite">${esc(summary(sim))}</p>` +
    `<figcaption>Simulation of the garbage collector in Kubernetes v1.38.0, one worker, with the Deployment and ReplicaSet controllers stopped. ` +
    `Click an object and pick a propagation policy; click a <em>block</em> badge to toggle blockOwnerDeletion, or <em>drain</em> to add or remove a finalizer that nothing else removes. ` +
    `Hover or focus a request to see the tree at that point. In the log, GC is the garbage collector and API the API server; on the tree, fg is the foregroundDeletion finalizer.</figcaption>` +
    `</figure>`
  );
}

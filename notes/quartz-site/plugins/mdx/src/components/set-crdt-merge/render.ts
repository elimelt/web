// Markup for the replicated-set figure. The state is the list of actions the
// reader has taken; every part is drawn from the world those actions produce,
// so the build shows the Dynamo cart case finished and the client redraws the
// same markup.

import { esc } from "../../shared/format";
import { agree, DESIGNS, DYNAMO, ELEMENTS, has, lwwStamps, orTags, REPLICAS, run, value, type Action, type Design, type Rid, type World } from "./model";

export const NAMES: Record<Design, string> = { union: "Union", twoP: "2P-set", lww: "LWW", or: "OR-set" };
const LONG: Record<Design, string> = {
  union: "union of visible items",
  twoP: "2P-set",
  lww: "LWW-element-set",
  or: "OR-set",
};

const others = (r: Rid): Rid[] => ([0, 1, 2] as Rid[]).filter((x) => x !== r);

function meta(w: World, r: Rid, d: Design, e: string): string {
  const rep = w[r];
  switch (d) {
    case "union":
      return "";
    case "twoP": {
      const a = rep.twoP.added.includes(e);
      const t = rep.twoP.removed.includes(e);
      return a ? (t ? "+ †" : "+") : "";
    }
    case "lww": {
      const s = lwwStamps(rep, e);
      return [s.add !== null ? `+${s.add}` : "", s.rem !== null ? `−${s.rem}` : ""].filter(Boolean).join(" ");
    }
    case "or": {
      const t = orTags(rep, e);
      return [t.live.join(" "), t.dead ? `†${t.dead}` : ""].filter(Boolean).join(" ");
    }
  }
}

function cardRows(w: World, prev: World | null, r: Rid, live: boolean): string {
  const dis = live ? "" : " disabled";
  return ELEMENTS.map((e) => {
    const cells = DESIGNS.map((d) => {
      const inSet = has(w[r], d, e);
      const changed = prev && has(prev[r], d, e) !== inSet ? " set-crdt-merge-changed" : "";
      const m = meta(w, r, d, e);
      const said =
        d === "twoP"
          ? m.replace("+ †", "in the add set and tombstoned").replace(/^\+$/, "in the add set")
          : d === "lww"
            ? m.replace("+", "newest add stamped ").replace("−", "newest remove stamped ")
            : m.replace("†", "tombstoned tags: ");
      return `<td class="set-crdt-merge-${inSet ? "in" : "out"}${changed}" aria-label="${NAMES[d]}: ${inSet ? "contains" : "does not contain"} ${e}${said ? `; ${said}` : ""}"><span class="set-crdt-merge-mark" aria-hidden="true">${inSet ? "✓" : "–"}</span><span class="set-crdt-merge-meta" aria-hidden="true">${esc(m)}</span></td>`;
    }).join("");
    return (
      `<tr><th scope="row"><span class="set-crdt-merge-el">${e}</span><span class="set-crdt-merge-ops">` +
      `<button type="button" name="add" data-at="${r}" data-e="${e}" aria-label="Add ${e} at ${REPLICAS[r]}"${dis}>+</button>` +
      `<button type="button" name="remove" data-at="${r}" data-e="${e}" aria-label="Remove ${e} at ${REPLICAS[r]}"${dis}>−</button></span></th>${cells}</tr>`
    );
  }).join("");
}

export function cards(w: World, prev: World | null, live = false): string {
  const dis = live ? "" : " disabled";
  return ([0, 1, 2] as Rid[])
    .map((r) => {
      const name = REPLICAS[r];
      const send = others(r)
        .map((t) => `<button type="button" name="send" data-from="${r}" data-to="${t}" aria-label="Send ${name}'s state to ${REPLICAS[t]}, which merges it"${dis}>→ ${REPLICAS[t]}</button>`)
        .join("");
      return (
        `<section class="set-crdt-merge-card" data-rid="${r}" aria-label="Replica ${name}">` +
        `<div class="set-crdt-merge-top"><span class="set-crdt-merge-handle" data-rid="${r}" title="Drag onto another replica to send it this state">${name}</span>` +
        `<span class="set-crdt-merge-clock">clock ${w[r].clock}</span><span class="set-crdt-merge-send">send state ${send}</span></div>` +
        `<table class="set-crdt-merge-table"><thead><tr><th scope="col"><span class="set-crdt-merge-sr">element</span></th>${DESIGNS.map((d) => `<th scope="col" title="${LONG[d]}">${NAMES[d]}</th>`).join("")}</tr></thead>` +
        `<tbody>${cardRows(w, prev, r, live)}</tbody></table></section>`
      );
    })
    .join("");
}

const fmt = (xs: string[]) => (xs.length ? `{${xs.join(", ")}}` : "∅");

export function verdict(w: World): string {
  return DESIGNS.map((d) => {
    const ok = agree(w, d);
    const vals = ok ? fmt(value(w[0], d)) : REPLICAS.map((n, i) => `${n} ${fmt(value(w[i], d))}`).join(" · ");
    return `<li class="set-crdt-merge-${ok ? "agree" : "differ"}"><strong>${NAMES[d]}</strong> ${ok ? "all agree:" : "differ:"} ${esc(vals)}</li>`;
  }).join("");
}

export function describe(a: Action): string {
  if (a.kind === "merge") return `${REPLICAS[a.from]}→${REPLICAS[a.to]}`;
  return `${REPLICAS[a.at]} ${a.kind === "add" ? "+" : "−"}${a.e}`;
}

export function trail(actions: Action[]): string {
  if (!actions.length) return `<li class="set-crdt-merge-none">nothing yet</li>`;
  return actions.map((a, i) => `<li${a.kind === "merge" ? ' class="set-crdt-merge-m"' : ""}><span>${i + 1}</span>${esc(describe(a))}</li>`).join("");
}

export function render(): string {
  const w = run(DYNAMO);
  const prev = run(DYNAMO.slice(0, -1));
  return [
    `<figure class="set-crdt-merge">`,
    `<div class="set-crdt-merge-cards" data-part="cards">${cards(w, prev)}</div>`,
    `<ul class="set-crdt-merge-verdict" data-part="verdict" aria-live="polite">${verdict(w)}</ul>`,
    `<div class="set-crdt-merge-history"><span class="set-crdt-merge-key">Actions</span><ol data-part="trail">${trail(DYNAMO)}</ol>`,
    `<span class="set-crdt-merge-actions"><button type="button" name="undo" disabled>Undo</button><button type="button" name="clear" disabled>Empty</button><button type="button" name="dynamo" disabled>Dynamo cart</button></span></div>`,
    `<figcaption>A simulation of three replicas running the four designs on the same actions, starting from Dynamo's cart case. “→ B” sends a replica's whole state to B, which merges it; dragging one replica's letter onto another does the same. ` +
      `2P-set shows + for an element in its add set and † for a tombstone, which is permanent. LWW shows the newest add (+) and remove (−) stamp; each replica stamps with its own counter, so two replicas can stamp the same value, and the element is present unless a remove is stamped strictly later than an add. ` +
      `OR-set shows live tags, and † counts tombstoned tags.</figcaption>`,
    `</figure>`,
  ].join("");
}

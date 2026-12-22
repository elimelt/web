// Markup for the Raft configuration quorums figure: a matrix of servers
// against configurations whose cells are the checkboxes, the change method
// above it, and below it a verdict for every pair of configurations that can
// be in force at once. The first unsafe pair's majorities are ringed in the
// matrix and its run is spelled out. The client redraws all of it from these
// functions on every change.

import { esc } from "../../shared/format";
import { analyze, diff, MODES, name, RAFT_DEV, SERVERS, servers, type Analysis, type Config, type Mask, type PairResult, type Setup, type Witness } from "./model";

const S = (i: number): string => `S${i + 1}`;
const cfg = (c: Config): string => (c.parts.length > 1 ? `${esc(c.name)} (joint)` : esc(c.name));

type RowKey = "c0" | "j1" | "c1" | "j2" | "c2";
interface Row {
  key: RowKey;
  label: string;
  note: string;
  editable: boolean;
  mask: Mask;
  /** Joint rows: members of either part. */
  config: Config;
}

function rows(a: Analysis): Row[] {
  const { setup, configs } = a;
  const broken = (k: "c1" | "c2") => (a.ruleBroken.includes(k) ? `<span class="raft-config-quorums-warn">changes ${diff(setup.c0, setup[k])} servers</span>` : "");
  const out: Row[] = [{ key: "c0", label: "C0", note: "committed", editable: true, mask: setup.c0, config: configs.c0 }];
  if (configs.j1) out.push({ key: "j1", label: "C0,1", note: "joint, term 1", editable: false, mask: setup.c0 | setup.c1, config: configs.j1 });
  out.push({ key: "c1", label: "C1", note: `L1 appends, term 1 ${broken("c1")}`, editable: true, mask: setup.c1, config: configs.c1 });
  if (configs.j2) out.push({ key: "j2", label: "C0,2", note: "joint, term 2", editable: false, mask: setup.c0 | setup.c2, config: configs.j2 });
  out.push({ key: "c2", label: "C2", note: `L2 appends, term 2 ${broken("c2")}`, editable: true, mask: setup.c2, config: configs.c2 });
  return out;
}

/** The pair whose majorities are ringed in the matrix: the first with a run, else the first with disjoint majorities. */
function shown(a: Analysis): PairResult | null {
  return a.pairs.find((p) => p.witness) ?? a.pairs.find((p) => p.disjoint) ?? null;
}

/** Per row, the servers ringed as vote set A (blue) and B (orange), and the leaders. */
function rings(a: Analysis): Map<string, { set: "a" | "b"; mask: Mask; leader: number | null; dashed: boolean }> {
  const out = new Map<string, { set: "a" | "b"; mask: Mask; leader: number | null; dashed: boolean }>();
  const p = shown(a);
  if (!p) return out;
  const w = p.witness;
  if (w?.kind === "two-leaders") {
    out.set(w.newer.name, { set: "a", mask: w.qNew, leader: w.a, dashed: false });
    out.set(w.older.name, { set: "b", mask: w.qOld, leader: w.b, dashed: false });
  } else if (w?.kind === "overwrite") {
    out.set(w.x.name, { set: "a", mask: w.mx, leader: w.l1, dashed: false });
    out.set(w.y.name, { set: "b", mask: w.my, leader: w.l2, dashed: false });
  } else if (p.disjoint) {
    out.set(p.x.name, { set: "b", mask: p.disjoint[0], leader: null, dashed: true });
    out.set(p.y.name, { set: "a", mask: p.disjoint[1], leader: null, dashed: true });
  }
  return out;
}

export function matrix(a: Analysis, live: boolean): string {
  const ring = rings(a);
  const head = `<thead><tr><th scope="col">Configuration</th>${[...Array(SERVERS).keys()].map((i) => `<th scope="col">${S(i)}</th>`).join("")}</tr></thead>`;
  const body = rows(a)
    .map((r) => {
      const rg = ring.get(r.config.name);
      const cells = [...Array(SERVERS).keys()]
        .map((i) => {
          const on = (r.mask >> i) & 1;
          const inRing = rg && (rg.mask >> i) & 1;
          const cls = ["raft-config-quorums-cell", inRing ? `raft-config-quorums-ring-${rg!.set}` : "", inRing && rg!.dashed ? "raft-config-quorums-dashed" : ""].filter(Boolean).join(" ");
          const lead = rg && rg.leader === i ? `<span class="raft-config-quorums-lead" aria-hidden="true">L</span>` : "";
          const inner = r.editable
            ? `<input type="checkbox" name="${r.key}-${i}" aria-label="${S(i)} in ${r.label}"${on ? " checked" : ""}${live ? "" : " disabled"}>`
            : `<span class="raft-config-quorums-dot" role="img" aria-label="${on ? `${S(i)} votes in ${r.label}` : `${S(i)} not in ${r.label}`}">${on ? "●" : ""}</span>`;
          return `<td class="${cls}">${inner}${lead}</td>`;
        })
        .join("");
      return `<tr class="${r.editable ? "" : "raft-config-quorums-derived"}"><th scope="row"><strong>${r.label}</strong> <span class="raft-config-quorums-note">${r.note}</span></th>${cells}</tr>`;
    })
    .join("");
  return `<table class="raft-config-quorums-matrix">${head}<tbody>${body}</tbody></table>`;
}

function run(w: Witness): string[] {
  if (w.kind === "two-leaders") {
    const others = servers(w.holders & ~(1 << w.appender));
    return [
      `${S(w.appender)} leads under ${cfg(w.older)}, appends ${cfg(w.newer)} and sends it to ${others.map(S).join(", ")} before it stops.`,
      `In the next term ${S(w.a)} wins with votes from ${name(w.qNew)}, a quorum of ${cfg(w.newer)}, the configuration in its log.`,
      `In the same term ${S(w.b)}, which never received ${cfg(w.newer)}, wins with votes from ${name(w.qOld)}, a quorum of ${cfg(w.older)}.`,
      `Two leaders hold one term.`,
    ];
  }
  return [
    `Term 1: ${S(w.l1)} leads C0, appends ${cfg(w.x)} and goes offline before any other server stores it.`,
    `Term 2: ${S(w.l2)} wins under C0 with votes from ${name(w.v2)}, appends ${cfg(w.y)} and commits it on ${name(w.my)}, a quorum of ${cfg(w.y)}.`,
    `Term 3: ${S(w.l1)} returns and wins under ${cfg(w.x)} with votes from ${name(w.mx)}; none of them holds an entry of term 2, so ${S(w.l1)}'s log is as up to date as theirs.`,
    `${S(w.l1)} overwrites the committed ${cfg(w.y)}.`,
  ];
}

function pairLine(p: PairResult, a: Analysis): string {
  const pair = `${cfg(p.x)} and ${cfg(p.y)}`;
  if (!p.disjoint) return `<li data-tone="good"><strong>${pair}:</strong> every quorum of one meets every quorum of the other.</li>`;
  const [qa, qb] = p.disjoint;
  if (p.witness) return `<li data-tone="bad"><strong>${pair}:</strong> quorums ${name(p.witness.kind === "two-leaders" ? p.witness.qOld : p.witness.mx)} and ${name(p.witness.kind === "two-leaders" ? p.witness.qNew : p.witness.my)} share no server.</li>`;
  let why = "but no run of the election rules uses them";
  if (p.relation === "siblings" && a.setup.mode === "fixed") {
    why = `but no run puts them to use: before appending ${cfg(p.y)}, L2 commits an entry of term 2 on a quorum of C0, and every quorum of ${cfg(p.x)} that could elect L1 includes one of those servers, which refuses its vote`;
  } else if (p.relation === "parent") {
    why = `but the leader that appended ${cfg(p.y)} holds it and is in every such quorum of ${cfg(p.x)}`;
  }
  return `<li data-tone="good"><strong>${pair}:</strong> quorums ${name(qa)} and ${name(qb)} share no server, ${why}.</li>`;
}

export function verdict(a: Analysis): string {
  if (a.empty.length) return `<p class="raft-config-quorums-head" data-tone="bad">${a.empty.map((k) => k.toUpperCase()).join(" and ")} ${a.empty.length > 1 ? "have" : "has"} no servers.</p>`;
  const first = a.pairs.find((p) => p.witness);
  const head = first
    ? `<p class="raft-config-quorums-head" data-tone="bad">Unsafe: ${first.witness!.kind === "two-leaders" ? "two leaders in one term" : "a committed entry is overwritten"}.</p>`
    : `<p class="raft-config-quorums-head" data-tone="good">Safe: no run elects two leaders or loses a committed entry.</p>`;
  const list = `<ul class="raft-config-quorums-pairs">${a.pairs.map((p) => pairLine(p, a)).join("")}</ul>`;
  const steps = first ? `<p class="raft-config-quorums-runhead">A run that does it (L marks the leaders in the matrix):</p><ol class="raft-config-quorums-run">${run(first.witness!).map((s) => `<li>${s}</li>`).join("")}</ol>` : "";
  return head + list + steps;
}

export function modes(setup: Setup, live: boolean): string {
  return MODES.map((m) => `<button type="button" name="mode" value="${m.id}" aria-pressed="${setup.mode === m.id}"${live ? "" : " disabled"}>${esc(m.label)}</button>`).join("");
}

export interface Props {
  mode?: string;
}

export function initialSetup(props: Props): Setup {
  const mode = MODES.some((m) => m.id === props.mode) ? (props.mode as Setup["mode"]) : "single";
  return { ...RAFT_DEV, mode };
}

export function render(props: Props = {}): string {
  const setup = initialSetup(props);
  const a = analyze(setup);
  return [
    `<figure class="raft-config-quorums" data-mode="${setup.mode}">`,
    `<div class="raft-config-quorums-modes" role="group" aria-label="Membership change method" data-part="modes">${modes(setup, false)}</div>`,
    `<div class="raft-config-quorums-table" data-part="matrix">${matrix(a, false)}</div>`,
    `<div class="raft-config-quorums-verdict" data-part="verdict" aria-live="polite">${verdict(a)}</div>`,
    `<figcaption>Tick a cell to put that server in a configuration. C2 is appended by a leader whose log lacks C1, as in the raft-dev report, which the figure starts from. For each pair of configurations that can be in force at once, every pair of quorums is checked by brute force; blue and orange rings mark two quorums that share no server (dashed when no run can use them).</figcaption>`,
    `</figure>`,
  ].join("");
}

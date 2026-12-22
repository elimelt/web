// Markup for the replica placement figure. The build renders the ring
// placement and its failure table with the controls disabled; the client
// redraws every part from these functions after each move.

import { esc } from "../../shared/format";
import { CHIPS, complete, failureTable, load, lossFor, NODE_NAME, NODES, partOf, PARTS, RACK_NAME, rackOf, ring, subsets, violations, type Placement } from "./model";

export interface State {
  pl: Placement;
  /** The selected chip, or -1. */
  selected: number;
  failed: number[];
}

export const initialState = (): State => ({ pl: ring(), selected: -1, failed: [] });

const P = "replica-placement-bins";
const d = (disabled: boolean) => (disabled ? " disabled" : "");
const pname = (p: number) => `P${p + 1}`;
const list = (xs: string[]) => (xs.length <= 1 ? xs.join("") : `${xs.slice(0, -1).join(", ")} and ${xs[xs.length - 1]}`);

function chip(s: State, c: number, disabled: boolean): string {
  const p = partOf(c);
  const loss = s.failed.length ? lossFor(s.pl, s.failed) : { majority: [], all: [] };
  const cls = [`${P}-chip`];
  if (s.selected >= 0 && partOf(s.selected) === p) cls.push(`${P}-sibling`);
  if (loss.all.includes(p)) cls.push(`${P}-lostall`);
  else if (loss.majority.includes(p)) cls.push(`${P}-lostmaj`);
  const where = s.pl[c] < 0 ? "in the tray" : `on ${NODE_NAME[s.pl[c]]}`;
  const label = `${pname(p)} replica ${(c % 3) + 1}, ${where}. ${s.selected === c ? "Selected: press a number 1 to 6 to move it to that node, or 0 for the tray" : "Press to select it"}.`;
  return `<button type="button" class="${cls.join(" ")}" name="chip" value="${c}" aria-pressed="${s.selected === c}" aria-label="${esc(label)}"${d(disabled)}>${p + 1}</button>`;
}

function chipsOn(s: State, n: number, disabled: boolean): string {
  const cs = [...Array(CHIPS).keys()].filter((c) => s.pl[c] === n).sort((a, b) => a - b);
  return cs.map((c) => chip(s, c, disabled)).join("");
}

export function binsHtml(s: State, disabled = true): string {
  const ld = load(s.pl);
  const racks = [0, 1].map((rack) => {
    const bins = [0, 1, 2].map((j) => {
      const n = rack * 3 + j;
      const failed = s.failed.includes(n);
      return [
        `<div class="${P}-bin" data-node="${n}" data-failed="${failed}">`,
        `<div class="${P}-binhead">`,
        `<button type="button" class="${P}-place" name="place" value="${n}" aria-label="${esc(`Node ${NODE_NAME[n]}, ${ld[n]} replicas. Press to move the selected replica here`)}"${d(disabled)}>${NODE_NAME[n]}</button>`,
        `<span class="${P}-load">${ld[n]}</span>`,
        `<button type="button" class="${P}-fail" name="fail" value="${n}" aria-pressed="${failed}" aria-label="${esc(`Fail node ${NODE_NAME[n]}`)}"${d(disabled)}>${failed ? "failed" : "fail"}</button>`,
        `</div>`,
        `<div class="${P}-binchips" data-node="${n}">${chipsOn(s, n, disabled)}</div>`,
        `</div>`,
      ].join("");
    });
    return `<div class="${P}-rack"><div class="${P}-rackname">Rack ${RACK_NAME[rack]}</div><div class="${P}-rackbins">${bins.join("")}</div></div>`;
  });
  const trayChips = chipsOn(s, -1, disabled);
  return [
    `<div class="${P}-racks">${racks.join("")}</div>`,
    `<div class="${P}-tray" data-node="-1"><button type="button" class="${P}-place ${P}-trayname" name="place" value="-1" aria-label="Tray. Press to move the selected replica back to the tray"${d(disabled)}>Tray</button><div class="${P}-binchips" data-node="-1">${trayChips || `<span class="${P}-empty">empty</span>`}</div></div>`,
  ].join("");
}

export function checksHtml(s: State): string {
  const v = violations(s.pl);
  const unplaced = [...Array(PARTS).keys()].filter((p) => !complete(s.pl, p)).length;
  const ld = load(s.pl);
  const parts: string[] = [];
  parts.push(`Load per node: ${ld.join(", ")}${ld.every((x) => x === ld[0]) ? " (balanced)" : ` (max ${Math.max(...ld)})`}.`);
  if (unplaced) parts.push(`${unplaced} partition${unplaced === 1 ? " is" : "s are"} not fully placed and ${unplaced === 1 ? "is" : "are"} left out of the failure counts.`);
  if (v.length)
    parts.push(
      `<span class="${P}-bad">${v
        .map((x) => (x.kind === "node" ? `${pname(x.part)} has two copies on ${NODE_NAME[x.where]}` : `${pname(x.part)} has all copies in rack ${RACK_NAME[x.where]}`))
        .join("; ")}.</span>`,
    );
  else if (!unplaced) parts.push(`<span class="${P}-good">No node holds two copies of a partition, and no rack holds all three.</span>`);
  return parts.join(" ");
}

export function tableHtml(s: State): string {
  const rows = failureTable(s.pl)
    .map(
      (r) =>
        `<tr><th scope="row">${r.k}</th><td>${r.sets}</td><td class="${r.majoritySets ? `${P}-warn` : ""}">${r.majoritySets}</td><td class="${r.allSets ? `${P}-bad` : ""}">${r.allSets}</td><td>${r.worst}</td></tr>`,
    )
    .join("");
  return `<table class="${P}-table"><thead><tr><th scope="col">Failed nodes</th><th scope="col">Sets</th><th scope="col">Some partition loses its majority</th><th scope="col">Some partition loses every copy</th><th scope="col">Most partitions without a majority</th></tr></thead><tbody>${rows}</tbody></table>`;
}

export function pairsHtml(s: State, disabled = true): string {
  const counts = subsets(2).map((pair) => ({ pair, n: lossFor(s.pl, pair).majority.length }));
  const max = Math.max(1, ...counts.map((c) => c.n));
  const cells: string[] = [`<span></span>`];
  for (let j = 0; j < NODES - 1; j++) cells.push(`<span class="${P}-axis">${NODE_NAME[j]}</span>`);
  for (let i = 1; i < NODES; i++) {
    cells.push(`<span class="${P}-axis">${NODE_NAME[i]}</span>`);
    for (let j = 0; j < NODES - 1; j++) {
      if (j >= i) {
        cells.push(`<span></span>`);
        continue;
      }
      const n = counts.find((c) => c.pair[0] === j && c.pair[1] === i)!.n;
      const on = s.failed.length === 2 && s.failed.includes(i) && s.failed.includes(j);
      const same = rackOf(i) === rackOf(j);
      cells.push(
        `<button type="button" class="${P}-pair${same ? ` ${P}-samerack` : ""}" name="pair" value="${j},${i}" aria-pressed="${on}" style="--v:${(n / max).toFixed(3)}" aria-label="${esc(`Fail ${NODE_NAME[j]} and ${NODE_NAME[i]}: ${n} partition${n === 1 ? "" : "s"} lose their majority`)}"${d(disabled)}>${n}</button>`,
      );
    }
  }
  return `<div class="${P}-pairs" role="group" aria-label="Partitions without a majority for each pair of failed nodes">${cells.join("")}</div>`;
}

export function statusHtml(s: State): string {
  if (!s.failed.length) return "No node has failed. Fail nodes with the buttons on the bins, or pick a pair in the grid.";
  const l = lossFor(s.pl, s.failed);
  const who = list(s.failed.map((n) => NODE_NAME[n]));
  const maj = l.majority.filter((p) => !l.all.includes(p));
  const parts = [`With ${who} down,`];
  if (!l.majority.length) parts.push("every fully placed partition keeps a majority of its copies.");
  else {
    if (l.all.length) parts.push(`${list(l.all.map(pname))} lose${l.all.length === 1 ? "s" : ""} every copy${maj.length ? "," : "."}`);
    if (maj.length) parts.push(`${list(maj.map(pname))} ${maj.length === 1 ? "keeps" : "keep"} one copy and no majority.`);
  }
  return parts.join(" ");
}

export interface Parts {
  bins: string;
  checks: string;
  table: string;
  pairs: string;
  status: string;
}

export const parts = (s: State, disabled = true): Parts => ({
  bins: binsHtml(s, disabled),
  checks: checksHtml(s),
  table: tableHtml(s),
  pairs: pairsHtml(s, disabled),
  status: statusHtml(s),
});

const CAPTION =
  "Twelve partitions with three replicas each on six nodes in two racks; each chip is one replica, numbered by partition. Select a chip and then a node (or press 1 to 6 with a chip selected) to move it. The table counts, over every set of one, two or three failed nodes, how many sets cost some fully placed partition its majority (two of three copies) or every copy, computed by enumeration for the current placement. The grid gives the partitions without a majority for each failed pair; same-rack pairs are outlined.";

export function render(): string {
  const s = initialState();
  const p = parts(s);
  return [
    `<figure class="${P}">`,
    `<div data-part="bins">${p.bins}</div>`,
    `<div class="${P}-presets"><span class="${P}-presetlbl">Place</span><button type="button" name="preset" value="ring" disabled>Ring</button><button type="button" name="preset" value="random" disabled>Random</button><button type="button" name="preset" value="copysets" disabled>Two copysets</button><button type="button" name="preset" value="tray" disabled>All in tray</button></div>`,
    `<p class="${P}-checks" data-part="checks" aria-live="polite">${p.checks}</p>`,
    `<div class="${P}-failure">`,
    `<div class="${P}-tablewrap" data-part="table">${p.table}</div>`,
    `<div class="${P}-pairwrap"><div class="${P}-pairtitle">Pairs</div><div data-part="pairs">${p.pairs}</div></div>`,
    `</div>`,
    `<p class="${P}-status" data-part="status" aria-live="polite">${p.status}</p>`,
    `<figcaption>${CAPTION}</figcaption>`,
    `</figure>`,
  ].join("");
}

// Markup for the cache-line ping-pong figure: one access order, chosen by
// clicking the cores, run on a packed and a padded layout side by side. The
// build renders the opening order with every control disabled; the client
// redraws the same parts from these functions after every access.

import { esc, num } from "../../shared/format";
import {
  ATOMIC,
  both,
  estimate,
  lineOf,
  MAX_ACCESSES,
  PACKED,
  PADDED,
  parseConfig,
  READER,
  START,
  tally,
  type Config,
  type Event,
  type Machine,
} from "./model";

export interface Props {
  threads?: unknown;
  readers?: unknown;
}

const STATE_NAME: Record<string, string> = { M: "Modified", E: "Exclusive", S: "Shared", I: "Invalid" };
const OUTCOME: Record<Event["source"], [string, string]> = {
  hit: ["H", "hit in its own cache"],
  core: ["T", "line transferred from core"],
  upgrade: ["U", "Shared line upgraded, other copies invalidated"],
  memory: ["M", "miss served from L3 or memory"],
};

const cell = (m: Machine, c: number): string => {
  const l = lineOf(m.stride, c);
  const s = m.state[c][l];
  return `<span class="lp-line">line ${l}</span> <b class="lp-st lp-s${s}" title="${STATE_NAME[s]}">${s}</b>`;
};

/** The state cells of one core's row: its counter and its line's state in each layout. */
export function rowParts(packed: Machine, padded: Machine, c: number): { val: string; pk: string; pd: string } {
  return { val: `c${c} = ${packed.value[c]}`, pk: cell(packed, c), pd: cell(padded, c) };
}

export function rows(packed: Machine, padded: Machine, disabled: boolean): string {
  return packed.roles
    .map((role, c) => {
      const p = rowParts(packed, padded, c);
      return `<tr class="lp-c${c}">
<th scope="row"><button type="button" name="core${c}" data-core="${c}"${disabled ? " disabled" : ""}><i class="lp-dot"></i>Core ${c} <span>${role === "write" ? "writes" : "reads"}</span></button></th>
<td data-part="val${c}">${p.val}</td><td data-part="pk${c}">${p.pk}</td><td data-part="pd${c}">${p.pd}</td>
</tr>`;
    })
    .join("");
}

const outcome = (e: Event, layout: string): string => {
  const [letter, what] = OUTCOME[e.source];
  const detail = e.source === "core" ? `${what} ${e.from}` : what;
  return `<span class="lp-o lp-o${letter}" title="${esc(`${layout}: ${detail}`)}">${letter}</span>`;
};

/** The access strip: one chip per access, with its outcome in each layout. */
export function sequence(packed: Machine, padded: Machine): string {
  const head = `<li class="lp-key" aria-hidden="true"><span>core</span><span>packed</span><span>padded</span></li>`;
  const chips = packed.trace
    .map((e, i) => {
      const verb = e.op === "write" ? "writes" : "reads";
      return `<li class="lp-ac lp-c${e.core}" aria-label="${esc(`Access ${i + 1}: core ${e.core} ${verb}`)}"><span class="lp-who">${e.core}</span>${outcome(e, "packed")}${outcome(padded.trace[i], "padded")}</li>`;
    })
    .join("");
  const empty = packed.trace.length ? "" : `<li class="lp-none">No accesses yet.</li>`;
  return head + chips + empty;
}

const ns = (v: number): string => (v >= 100 ? num(v, 0) : num(v, 1));
const ns1 = (v: number): string => num(v, 1);
const ns2 = (v: number): string => num(v, 2);

/** The totals table body for both layouts, with the estimate and the measured medians. */
export function totals(cfg: Config, packed: Machine, padded: Machine): string {
  const a = tally(packed);
  const b = tally(padded);
  const r = (label: string, x: string, y: string, cls = "") =>
    `<tr${cls ? ` class="${cls}"` : ""}><th scope="row">${label}</th><td>${x}</td><td>${y}</td></tr>`;
  const out = [
    r("Line transfers between cores", String(a.fromCore), String(b.fromCore)),
    r("Copies invalidated", String(a.invalidations), String(b.invalidations)),
  ];
  if (!cfg.readers) {
    const local = ATOMIC[cfg.threads].padded;
    const ea = estimate(packed, local);
    const eb = estimate(padded, local);
    out.push(r("Estimate, ns per increment per thread", ea ? ns(ea.perThread) : "–", eb ? ns(eb.perThread) : "–", "lp-est"));
    out.push(r(`Measured, atomic, ${cfg.threads} threads`, ns1(ATOMIC[cfg.threads].packed), ns1(ATOMIC[cfg.threads].padded), "lp-meas"));
  } else {
    const m = READER[cfg.threads];
    out.push(r(`Measured, readers, ns per load`, ns2(m.packed.readers), ns2(m.padded.readers), "lp-meas"));
    out.push(r(`Measured, writer, ns per increment`, ns2(m.packed.writer), ns2(m.padded.writer), "lp-meas"));
  }
  return out.join("");
}

const radio = (name: string, value: string, label: string, checked: boolean) =>
  `<label><input type="radio" name="${name}" value="${value}"${checked ? " checked" : ""} disabled><span>${label}</span></label>`;

export function render(props: Props = {}): string {
  const cfg = parseConfig(props.threads ?? 4, props.readers);
  const { packed, padded, schedule } = both(cfg, START);
  return `<figure class="lp" data-threads="${cfg.threads}" data-readers="${cfg.readers}" data-seq="${schedule.join(",")}" data-max="${MAX_ACCESSES}">
<form class="lp-set" aria-label="Benchmark setup">
<fieldset><legend>Threads</legend>${radio("threads", "2", "2", cfg.threads === 2)}${radio("threads", "4", "4", cfg.threads === 4)}</fieldset>
<fieldset><legend>Cores after core 0</legend>${radio("mode", "write", "write", !cfg.readers)}${radio("mode", "read", "read", cfg.readers)}</fieldset>
</form>
<table class="lp-cores">
<thead><tr><th scope="col">Next access</th><th scope="col">Counter</th><th scope="col">Packed, stride ${PACKED}</th><th scope="col">Padded, stride ${PADDED}</th></tr></thead>
<tbody data-part="rows">${rows(packed, padded, true)}</tbody>
</table>
<div class="lp-seqbox">
<div class="lp-seqhead"><span>Accesses, in order</span><span class="lp-edit"><button type="button" name="undo" disabled>Undo</button><button type="button" name="clear" disabled>Clear</button></span></div>
<ol class="lp-seq" data-part="seq" aria-live="polite">${sequence(packed, padded)}</ol>
</div>
<table class="lp-tally">
<thead><tr><th scope="col"></th><th scope="col">Packed</th><th scope="col">Padded</th></tr></thead>
<tbody data-part="totals">${totals(cfg, packed, padded)}</tbody>
</table>
<figcaption>Simulation of MESI with no store buffer, on one access order applied to both layouts. A core's button makes it access its own counter once. H: hit; T: the line moves from another core's Modified copy; U: a Shared line is upgraded and the other copies invalidated; M: miss served from L3 or memory. The estimate charges each transfer the measured one-way handoff between the two vCPUs and every other increment the padded time; writers that share a line take turns, so it multiplies the line's mean cost by its number of writers. First-touch misses are not counted. Measured values are the benchmark medians from <a href="#measurements">Measurements</a>.</figcaption>
</figure>`;
}

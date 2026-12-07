// Markup for the TSO explorer. The build renders the chosen test and model in
// its initial state with every control disabled; the client redraws the same
// parts from these functions after every action.

import { esc } from "../../shared/format";
import {
  actionText,
  canDrain,
  canExec,
  candidateOutcomes,
  enumerate,
  isFinal,
  locations,
  modelKey,
  MODELS,
  initial,
  instrText,
  outcomeOf,
  replay,
  TESTS,
  testById,
  type Action,
  type Enumeration,
  type ModelId,
  type State,
  type Test,
} from "./model";
import { MEASURED } from "./data";

export interface Props {
  test?: unknown;
  model?: unknown;
}

// Enumerations are small (at most a few hundred states); compute each once.
const cache = new Map<string, Enumeration>();
export function allowed(test: Test, model: ModelId): Enumeration {
  const k = `${test.id}/${model}`;
  let e = cache.get(k);
  if (!e) cache.set(k, (e = enumerate(test, model)));
  return e;
}

export interface View {
  test: Test;
  model: ModelId;
  path: Action[];
  state: State;
  live: boolean;
}

const dis = (on: boolean) => (on ? "" : " disabled");

export function machine(v: View): string {
  const { test, model, state: s, live } = v;
  const threads = test.threads
    .map((code, t) => {
      const lines = code
        .map((ins, i) => {
          const cls = i < s.pc[t] ? "tx-done" : i === s.pc[t] ? "tx-next" : "";
          return `<li class="${cls}"><code>${esc(instrText(ins))}</code></li>`;
        })
        .join("");
      const regs = code
        .filter((i) => i.k === "R")
        .map((i) => (i.k === "R" ? `<span>${i.reg} = <b>${s.regs[i.reg]}</b></span>` : ""))
        .join("");
      const buf =
        model === "sc"
          ? ""
          : `<div class="tx-buf" aria-label="T${t} store buffer"><span class="tx-buf-label">buffer</span>${
              s.buf[t].length === 0
                ? `<span class="tx-empty">empty</span>`
                : s.buf[t]
                    .map(
                      (st, i) =>
                        `<button type="button" class="tx-entry" data-act="drain" data-t="${t}" data-i="${i}" title="Drain this store to memory"${dis(live && canDrain(model, s, t, i))}>${esc(st.loc)}=${st.val}</button>`,
                    )
                    .join("")
            }</div>`;
      return `<div class="tx-thread" style="--tx-c: var(--fig-${["blue", "orange", "green", "purple"][t]})">
<div class="tx-head"><span class="tx-name">T${t}</span><button type="button" data-act="exec" data-t="${t}"${dis(live && canExec(test, model, s, t))}>step</button></div>
<ol class="tx-code">${lines}</ol>${buf}<div class="tx-regs">${regs || "&nbsp;"}</div></div>`;
    })
    .join("");
  const mem = locations(test)
    .map((l) => `<span class="tx-cell"><span>${l}</span><b>${s.mem[l]}</b></span>`)
    .join("");
  return `<div class="tx-threads" data-n="${test.threads.length}">${threads}</div>
<div class="tx-mem"><span class="tx-mem-label">memory</span>${mem}</div>`;
}

const fmtPct = (n: number, total: number): string => {
  if (n === 0) return "0";
  const p = (100 * n) / total;
  return p >= 10 ? `${p.toFixed(1)}%` : p >= 0.01 ? `${p.toPrecision(2)}%` : "&lt;0.01%";
};

export function outcomes(v: View): string {
  const { test, model, state, live } = v;
  const rows = candidateOutcomes(test);
  const sets = Object.fromEntries(MODELS.map((m) => [m.id, allowed(test, m.id).outcomes]));
  const meas = MEASURED[test.id];
  const current = isFinal(test, state) ? outcomeOf(test, state) : null;
  const body = rows
    .filter((o) => o === test.relaxed || MODELS.some((m) => sets[m.id].has(o)) || (meas && meas.counts[o]))
    .map((o) => {
      const can = sets[model].has(o);
      const cls = [o === test.relaxed ? "tx-relaxed" : "", o === current ? "tx-current" : ""].filter(Boolean).join(" ");
      const cells = MODELS.map(
        (m) => `<td class="${sets[m.id].has(o) ? "tx-yes" : "tx-no"}${m.id === model ? " tx-sel" : ""}">${sets[m.id].has(o) ? "yes" : "no"}</td>`,
      ).join("");
      const n = meas ? meas.counts[o] ?? 0 : 0;
      const label = esc(o).replace(/ /g, "&#8203; ");
      const first = can
        ? `<button type="button" data-act="witness" data-o="${esc(o)}" title="Load an execution that ends here"${dis(live)}>${label}</button>`
        : `<span>${label}</span>`;
      return `<tr class="${cls}"><th scope="row">${first}</th>${cells}<td class="tx-meas" title="${n.toLocaleString("en-US")} of ${meas ? meas.total.toLocaleString("en-US") : 0}">${meas ? fmtPct(n, meas.total) : "&ndash;"}</td></tr>`;
    })
    .join("");
  const head = MODELS.map((m) => `<th scope="col"${m.id === model ? ' class="tx-sel"' : ""}>${m.label}</th>`).join("");
  return `<table class="tx-table"><thead><tr><th scope="col">outcome</th>${head}<th scope="col">this VM</th></tr></thead><tbody>${body}</tbody></table>`;
}

export function status(v: View): string {
  const { test, model, path, state } = v;
  const label = MODELS.find((m) => m.id === model)!.label;
  if (isFinal(test, state)) {
    const o = outcomeOf(test, state);
    const sc = allowed(test, "sc").outcomes.has(o);
    return `Finished after ${path.length} actions with ${o}. ${sc ? "SC also allows this outcome." : "SC forbids this outcome."}`;
  }
  if (path.length === 0) {
    const n = allowed(test, model).outcomes.size;
    return `${label}: ${n} final outcome${n === 1 ? "" : "s"} reachable (exhaustive search, ${allowed(test, model).states} states). ${
      model === "sc" ? "Press step to run a thread's next instruction." : "Press step to run a thread's next instruction, or a buffered store to drain it."
    }`;
  }
  const before = replay(test, model, path.slice(0, -1));
  return `Action ${path.length}: ${actionText(test, before, path[path.length - 1])}.`;
}

export function render(props: Props): string {
  const test = testById(props.test);
  const model = modelKey(props.model);
  const v: View = { test, model, path: [], state: initial(test), live: false };
  const tests = TESTS.map(
    (t) => `<button type="button" data-act="test" data-test="${t.id}" aria-pressed="${t.id === test.id}" disabled>${esc(t.label)}</button>`,
  ).join("");
  const models = MODELS.map(
    (m) => `<button type="button" data-act="model" data-model="${m.id}" aria-pressed="${m.id === model}" disabled>${m.label}</button>`,
  ).join("");
  return `<figure class="tx" data-test="${test.id}" data-model="${model}">
<div class="tx-bar"><div class="tx-group" role="group" aria-label="Litmus test">${tests}</div><div class="tx-group" role="group" aria-label="Memory model">${models}</div></div>
<p class="tx-blurb" data-part="blurb">${esc(test.blurb)}</p>
<div class="tx-machine" data-part="machine">${machine(v)}</div>
<div class="tx-controls"><button type="button" name="random" disabled>random step</button><button type="button" name="undo" disabled>undo</button><button type="button" name="reset" disabled>reset</button></div>
<p class="tx-status" data-part="status" aria-live="polite">${esc(status(v))}</p>
<div class="tx-outcomes" data-part="outcomes">${outcomes(v)}</div>
<figcaption>Simulation of the SC, x86-TSO and PSO abstract machines. Each table row is a final outcome; a model column says whether an exhaustive search of that machine reaches it, and clicking an outcome loads one execution that does. The last column replays how often each outcome occurred on a 4-vCPU x86 VM (${MEASURED_NOTE}); hover a cell for the count.</figcaption>
</figure>`;
}

const MEASURED_NOTE = (() => {
  const any = Object.values(MEASURED)[0];
  return any ? `${any.runs} runs of ${(any.total / any.runs / 1e6).toLocaleString("en-US")} million instances per test` : "no data";
})();

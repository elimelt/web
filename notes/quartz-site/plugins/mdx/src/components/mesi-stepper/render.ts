// Markup for the coherence protocol stepper. The build renders the preset's
// starting state with every control disabled; the client redraws the same
// parts from these functions after every operation.

import { esc } from "../../shared/format";
import {
  DIR,
  PRESETS,
  PROTOCOLS,
  STATE_NAME,
  describe,
  presetKey,
  protocolKey,
  run,
  type Machine,
  type Msg,
  type Protocol,
  type Step,
} from "./model";

export interface Props {
  preset?: unknown;
  protocol?: unknown;
}

const CAPTIONS: Record<string, string> = {
  upgrade:
    "Simulation of a directory protocol for one cache line. Step runs the preset's operations: three cores read the line, then core 0 writes it. The buttons under each core issue any other load, store or eviction, and a protocol button replays the same operations under that protocol. Each operation completes before the next starts, so only stable states appear.",
  private:
    "Simulation. One core reads a line that no other core holds and then writes it. Under MSI the read returns the line Shared and the write must ask the directory for ownership; MESI grants the line Exclusive, and the write needs no message.",
  producer:
    "Simulation. Core 0 writes the line and cores 1 and 2 read it, twice. Compare the rows of the table: MESI writes the dirty line back on each first read and serves the second reader from memory, MOESI keeps the dirty line in core 0 in state O, and MESIF serves the second reader from the newest reader's F copy.",
};

const where = (x: number): string => (x === DIR ? "Dir" : `C${x}`);
const verb: Record<string, string> = { load: "loads", store: "stores", evict: "evicts" };

export function core(m: Machine, c: number): string {
  const s = m.state[c];
  const v = m.version[c];
  return `<span class="ms-cname">Core ${c}</span>
<span class="ms-state ms-s${s}" title="${STATE_NAME[s]}">${s}</span>
<span class="ms-sname">${STATE_NAME[s]}</span>
<span class="ms-ver">${v === null ? "no copy" : `holds v${v}`}</span>`;
}

export function home(m: Machine): string {
  const stale = m.memory < m.latest;
  const sh = [...m.sharers].sort((a, b) => a - b);
  return `<span class="ms-cname">Directory</span>
<span class="ms-dline">owner: ${m.owner < 0 ? "none" : `core ${m.owner}`}</span>
<span class="ms-dline">sharers: ${sh.length ? sh.map((c) => `${c}`).join(", ") : "none"}</span>
<span class="ms-ver${stale ? " ms-stale" : ""}">memory v${m.memory}${stale ? " (stale)" : ""}</span>`;
}

export function messages(m: Machine): string {
  const e = m.trace[m.trace.length - 1];
  const msgs: Msg[] = e ? e.msgs : [];
  const head = `<span class="ms-mhead">Messages in this step: <b>${msgs.length}</b></span>`;
  const chips = msgs
    .map((x) => {
      const cls = x.kind === "Data" ? " ms-mdata" : x.kind === "Inv" ? " ms-minv" : "";
      return `<span class="ms-msg${cls}">${where(x.from)}&#8202;&#8594;&#8202;${where(x.to)} <b>${esc(x.kind)}</b></span>`;
    })
    .join("");
  return head + chips;
}

export function event(m: Machine): string {
  return esc(describe(m.trace[m.trace.length - 1]));
}

/** The same history of operations under every protocol. */
export function table(protocol: Protocol, n: number, history: Step[]): string {
  const rows = PROTOCOLS.map((p) => {
    const k = run(p, n, history).counts;
    const cur = p === protocol ? ` class="ms-cur"` : "";
    return `<tr${cur}><th scope="row">${p}</th><td>${k.messages}</td><td>${k.fromCache}</td><td>${k.fromMemory}</td><td>${k.writebacks}</td></tr>`;
  }).join("");
  return `<thead><tr><th scope="col">Protocol</th><th scope="col">Messages</th><th scope="col">Data from a cache</th><th scope="col">Data from memory</th><th scope="col">Write&shy;backs</th></tr></thead><tbody>${rows}</tbody>`;
}

export function scriptText(key: string, done: number): string {
  const s = PRESETS[key].script;
  if (done >= s.length) return `Preset done (${s.length} of ${s.length}).`;
  const next = s[done];
  return `Next ${done + 1} of ${s.length}: core ${next.core} ${verb[next.op]}.`;
}

export function render(props: Props = {}): string {
  const key = presetKey(props.preset);
  const pr = PRESETS[key];
  const protocol = protocolKey(props.protocol, pr.protocol);
  const n = pr.cores;
  const m = run(protocol, n, []);
  const protos = PROTOCOLS.map(
    (p) => `<button type="button" name="proto-${p}" aria-pressed="${p === protocol}" disabled>${p}</button>`,
  ).join("");
  const cores = Array.from(
    { length: n },
    (_, c) => `<div class="ms-card ms-c${c}">
<div class="ms-cbody" data-part="core${c}">${core(m, c)}</div>
<div class="ms-ops"><button type="button" name="load${c}" disabled>Load</button><button type="button" name="store${c}" disabled>Store</button><button type="button" name="evict${c}" disabled>Evict</button></div>
</div>`,
  ).join("");
  return `<figure class="ms" data-preset="${key}" data-protocol="${protocol}" aria-label="${esc(pr.label)}">
<div class="ms-top">
<span class="ms-protos" role="group" aria-label="Protocol">${protos}</span>
<span class="ms-run"><span class="ms-script" data-part="script">${esc(scriptText(key, 0))}</span><button type="button" name="step" disabled>Step</button><button type="button" name="reset" disabled>Reset</button></span>
</div>
<div class="ms-grid ms-n${n}">${cores}<div class="ms-card ms-home" data-part="home">${home(m)}</div></div>
<p class="ms-event" data-part="event" aria-live="polite">${event(m)}</p>
<div class="ms-msgs" data-part="msgs">${messages(m)}</div>
<table class="ms-table" data-part="table">${table(protocol, n, [])}</table>
<figcaption>${esc(CAPTIONS[key])}</figcaption>
</figure>`;
}

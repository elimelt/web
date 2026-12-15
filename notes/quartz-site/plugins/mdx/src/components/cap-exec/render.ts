// Markup for the execve capability figure. The build renders the chosen
// recorded case with every control disabled; the client redraws the grid,
// the rule lines, the masks and the match line from these functions when the
// reader toggles a capability, a uid or a flag.

import { esc } from "../../shared/format";
import {
  CAP_NAMES,
  CASES,
  bit,
  execve,
  findCase,
  OTHERS,
  presetKey,
  sameResult,
  SHOWN,
  type After,
  type Before,
  type FileCaps,
  type GridRow,
  type Result,
  type SetName,
} from "./model";
import { KERNEL } from "./data";

export interface Props {
  preset?: unknown;
}

export interface State {
  before: Before;
  file: FileCaps;
}

export function initialState(preset: unknown): State {
  const c = CASES.find((x) => x.key === presetKey(preset))!;
  return { before: { ...c.before }, file: { ...c.fcaps } };
}

const SETS: [GridRow & keyof After, string][] = [
  ["inh", "inheritable"],
  ["perm", "permitted"],
  ["eff", "effective"],
  ["bset", "bounding"],
  ["amb", "ambient"],
];

const head = (c: number) => CAP_NAMES[c].slice(4).replace(/_/g, "_<wbr>");

/** Count of set bits among the "others" capabilities. */
const othersOn = (m: bigint) => OTHERS.filter((c) => (m & bit(c)) !== 0n).length;

function inCell(row: GridRow, label: string, m: bigint): string {
  const cells = SHOWN.map((c) => {
    const on = (m & bit(c)) !== 0n;
    return `<span role="cell"><button type="button" class="cpx-cell" name="cell" data-row="${row}" data-col="${c}" aria-pressed="${on}" aria-label="${esc(`${label} ${CAP_NAMES[c]}`)}" disabled>${on ? "1" : "0"}</button></span>`;
  });
  const n = othersOn(m);
  const pressed = n === OTHERS.length ? "true" : n ? "mixed" : "false";
  cells.push(
    `<span role="cell"><button type="button" class="cpx-cell cpx-oth" name="cell" data-row="${row}" data-col="others" aria-pressed="${pressed}" aria-label="${esc(`${label}, the other ${OTHERS.length} capabilities: ${n} set`)}" disabled>${n}</button></span>`,
  );
  return cells.join("");
}

function outCell(m: bigint | null, was: bigint): string {
  const cells = SHOWN.map((c) => {
    if (m === null) return `<span role="cell" class="cpx-cell cpx-out cpx-na"></span>`;
    const on = (m & bit(c)) !== 0n;
    const before = (was & bit(c)) !== 0n;
    const diff = on && !before ? "gain" : !on && before ? "loss" : "";
    return `<span role="cell" class="cpx-cell cpx-out" data-on="${on}" data-diff="${diff}">${on ? "1" : "0"}</span>`;
  });
  if (m === null) cells.push(`<span role="cell" class="cpx-cell cpx-out cpx-na"></span>`);
  else {
    const n = othersOn(m);
    const w = othersOn(was);
    const both = othersOn(m & was);
    const diff = n > both && w > both ? "both" : n > both ? "gain" : w > both ? "loss" : "";
    cells.push(`<span role="cell" class="cpx-cell cpx-out cpx-oth" data-on="${n === OTHERS.length ? "true" : n ? "mixed" : "false"}" data-diff="${diff}">${n}</span>`);
  }
  return cells.join("");
}

const row = (cls: string, label: string, cells: string) =>
  `<div class="cpx-row ${cls}" role="row"><span role="rowheader" class="cpx-rl">${label}</span>${cells}</div>`;
const section = (text: string) => `<div class="cpx-row cpx-sec" role="row"><span role="rowheader">${text}</span></div>`;

export function grid(s: State, r: Result): string {
  const b = s.before;
  const f = s.file;
  const out: string[] = [];
  out.push(
    `<div class="cpx-row cpx-head" role="row"><span role="columnheader" class="cpx-rl">set</span>${SHOWN.map((c) => `<span role="columnheader">${head(c)}</span>`).join("")}<span role="columnheader">others<br>(of ${OTHERS.length})</span></div>`,
  );
  out.push(section("Before execve: the process"));
  for (const [k, label] of SETS) out.push(row("cpx-in", label, inCell(k, label, b[k])));
  out.push(section("The file"));
  out.push(row("cpx-in cpx-file", "fP <small>permitted</small>", inCell("fP", "file permitted", f.fP)));
  out.push(row("cpx-in cpx-file", "fI <small>inheritable</small>", inCell("fI", "file inheritable", f.fI)));
  out.push(
    row(
      "cpx-in cpx-file",
      "fE <small>effective bit</small>",
      `<span role="cell" class="cpx-wide"><button type="button" class="cpx-cell cpx-fe" name="fE" aria-pressed="${f.fE}" disabled>${f.fE ? "set: new effective = new permitted" : "clear: new effective = new ambient"}</button></span>`,
    ),
  );
  out.push(section(r.error ? "After execve: none, execve returns EPERM and the process keeps its old state" : "After execve: the new program"));
  for (const [k, label] of SETS) out.push(row("cpx-after", label, outCell(r.after ? r.after[k] : null, b[k])));
  return out.join("");
}

export function rules(r: Result): string {
  return r.rules.map((x) => `<li data-tone="${x.tone}">${esc(x.text)}</li>`).join("");
}

export const hex16 = (m: bigint) => m.toString(16).padStart(16, "0");

export function hex(s: State, r: Result): string {
  const b = s.before;
  const f = s.file;
  const names: [SetName, string][] = [
    ["inh", "CapInh"],
    ["perm", "CapPrm"],
    ["eff", "CapEff"],
    ["bset", "CapBnd"],
    ["amb", "CapAmb"],
  ];
  const lines = [`<span class="cpx-hk"></span><span class="cpx-hh">before</span><span class="cpx-hh">after</span>`];
  for (const [k, n] of names) {
    lines.push(`<span class="cpx-hk">${n}</span><code>${hex16(b[k])}</code><code>${r.after ? hex16(r.after[k]) : "EPERM"}</code>`);
  }
  lines.push(`<span class="cpx-hk">uid r/e/s</span><code>${b.ruid} ${b.euid} ${b.euid}</code><code>${r.after ? `${r.after.ruid} ${r.after.euid} ${r.after.suid}` : "EPERM"}</code>`);
  lines.push(`<span class="cpx-hk">fP</span><code>${hex16(f.fP)}</code><span class="cpx-hn">file</span>`);
  lines.push(`<span class="cpx-hk">fI</span><code>${hex16(f.fI)}</code><span class="cpx-hn">fE ${f.fE ? "1" : "0"}</span>`);
  return lines.join("");
}

export function outcome(r: Result): string {
  if (r.error) return `<span class="cpx-big" data-tone="error">execve fails: EPERM</span>`;
  const a = r.after!;
  return `<span class="cpx-big" data-tone="ok">execve succeeds</span><span class="cpx-uids">ruid ${a.ruid}, euid ${a.euid}, saved uid ${a.suid}</span>`;
}

export function match(s: State, r: Result): { text: string; tone: string } {
  const c = findCase(s.before, s.file);
  const k = KERNEL.replace(/\.\d+$/, "");
  if (!c) return { text: `Not one of the ${CASES.length} recorded cases. The rules above reproduce all ${CASES.length}.`, tone: "" };
  return sameResult(r, c.after)
    ? { text: `Recorded case "${c.name}": ${k} recorded the same result.`, tone: "good" }
    : { text: `Recorded case "${c.name}": ${k} recorded a different result.`, tone: "bad" };
}

export function idControls(s: State): string {
  const b = s.before;
  const f = s.file;
  const btn = (name: string, value: string, text: string, on: boolean) =>
    `<button type="button" name="${name}" value="${value}" aria-pressed="${on}" disabled>${esc(text)}</button>`;
  const group = (label: string, body: string) =>
    `<div class="cpx-group" role="group" aria-label="${esc(label)}"><span class="cpx-glabel" aria-hidden="true">${esc(label)}</span><span class="cpx-opts">${body}</span></div>`;
  return [
    group("Real UID", btn("ruid", "0", "0", b.ruid === 0) + btn("ruid", "1000", "1000", b.ruid === 1000)),
    group("Effective UID", btn("euid", "0", "0", b.euid === 0) + btn("euid", "1000", "1000", b.euid === 1000)),
    group(
      "File set-user-ID",
      btn("suid", "none", "off", f.suid === null) + btn("suid", "0", "owner root", f.suid === 0) + btn("suid", "65534", "owner nobody", f.suid === 65534),
    ),
    group("Flags", btn("nnp", "on", "no_new_privs", b.nnp) + btn("noroot", "on", "SECBIT_NOROOT", b.noroot)),
  ].join("");
}

export function caption(): string {
  return `Capability sets before and after execve, computed in the page from Linux 6.18's rules (bprm_fill_uid in fs/exec.c, cap_bprm_creds_from_file in security/commoncap.c). Click a cell in the before or file rows to toggle that capability; the after rows recompute. "others" counts the other ${OTHERS.length} capabilities and toggles them together. Toggles keep the kernel's invariants: effective and ambient stay within permitted, ambient within inheritable. The test machine's bounding set lacks CAP_SYS_RESOURCE. The ${CASES.length} cases were recorded with launch.c on ${KERNEL}; the masks match /proc/self/status.`;
}

export function render(props: Props = {}): string {
  const key = presetKey(props.preset);
  const s = initialState(key);
  const r = execve(s.before, s.file);
  const m = match(s, r);
  const options =
    CASES.map((c) => `<option value="${c.key}"${c.key === key ? " selected" : ""}>${esc(c.name)}</option>`).join("") +
    `<option value="custom" hidden>Your state</option>`;
  return `<figure class="cpx" data-preset="${key}" aria-label="Capabilities across execve">
<div class="cpx-top"><label class="cpx-preset"><span>Case</span><select name="preset" disabled>${options}</select></label></div>
<div class="cpx-ids" data-part="ids">${idControls(s)}</div>
<div class="cpx-scroll"><div class="cpx-grid" role="table" aria-label="Capability sets" data-part="grid">${grid(s, r)}</div></div>
<ul class="cpx-legend" aria-hidden="true"><li><i class="cpx-sw cpx-sw-on"></i>set</li><li><i class="cpx-sw cpx-sw-gain"></i>gained by execve</li><li><i class="cpx-sw cpx-sw-loss"></i>lost by execve</li></ul>
<p class="cpx-outcome" data-part="outcome" aria-live="polite">${outcome(r)}</p>
<ol class="cpx-rules" data-part="rules" aria-label="Rules applied, in kernel order">${rules(r)}</ol>
<p class="cpx-match" data-part="match" data-tone="${m.tone}">${esc(m.text)}</p>
<div class="cpx-hex" data-part="hex" aria-label="Masks in hexadecimal">${hex(s, r)}</div>
<figcaption>${esc(caption())}</figcaption>
</figure>`;
}

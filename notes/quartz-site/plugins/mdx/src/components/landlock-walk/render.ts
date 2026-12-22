// Markup for the Landlock path walk. The build renders a preset with the
// controls disabled; the client keeps the same markup and updates it in place
// as the reader edits layers, picks a file or an access, and steps the walk.

import { esc } from "../../shared/format";
import { COST, KERNEL, SCENARIOS } from "./data";
import {
  accessKey,
  benchChecks,
  decide,
  DIRS,
  fileKey,
  fullPath,
  letters,
  matchScenario,
  MAX_LAYERS,
  PRESETS,
  presetKey,
  recorded,
  RIGHTS,
  scenarioLayers,
  TREE,
  type Access,
  type Layer,
  type Outcome,
} from "./model";

export interface Props {
  preset?: unknown;
  file?: unknown;
  access?: unknown;
}

export interface State {
  layers: Layer[];
  file: string;
  access: Access;
  /** 0 is before the walk; k is after the k-th dentry. */
  step: number;
}

export function initialState(props: Props): State {
  const p = PRESETS.find((x) => x.key === presetKey(props.preset))!;
  return {
    layers: scenarioLayers(SCENARIOS[p.scenario]),
    file: fileKey(props.file, p.file),
    access: accessKey(props.access, p.access),
    step: 0,
  };
}

export const ACCESSES: Access[] = ["read", "write", "execute"];
export const COST_LAYERS = [1, 4, 16];

const fileName = (key: string) => key.split("/").pop()!;
const layerList = (xs: number[]) => (xs.length === 1 ? `layer ${xs[0] + 1}` : `layers ${xs.map((i) => i + 1).join(" and ")}`);

/** How many steps the walk has; 0 when there is no walk. */
export function stepCount(o: Outcome): number {
  return o.kind === "walk" ? o.walk.steps.length : 0;
}

export function stepLabel(o: Outcome, step: number): string {
  if (o.kind === "setup") return "No walk: setup failed";
  if (o.walk.unchecked) return "No walk: right not handled";
  return step === 0 ? `Before the walk (${o.walk.steps.length} dentries)` : `Dentry ${step} of ${o.walk.steps.length}`;
}

/** One sentence about the current step. */
export function narration(s: State, o: Outcome): string {
  if (o.kind === "setup") return `${o.error.text} Fix the rule or the handled rights to see the walk.`;
  const w = o.walk;
  if (w.unchecked) return `No layer handles ${s.access}, so landlock_init_layer_masks leaves nothing to check and the open is allowed without a walk.`;
  const live = w.start.map((m, i) => (m ? i : -1)).filter((i) => i >= 0);
  if (s.step === 0) {
    const skip = s.layers.map((_, i) => i).filter((i) => !w.start[i]);
    return `Open ${fullPath(s.file)} for ${s.access}: ${layerList(live)} ${live.length === 1 ? "handles" : "handle"} ${s.access} and must ${live.length === 1 ? "" : "each "}find a rule granting it${skip.length ? `; ${layerList(skip)} ${skip.length === 1 ? "does" : "do"} not handle it and ${skip.length === 1 ? "is" : "are"} not checked` : ""}. The walk starts at the file itself.`;
  }
  const st = w.steps[s.step - 1];
  const before = s.step === 1 ? w.start : w.steps[s.step - 2].masks;
  const parts: string[] = [];
  st.rules.forEach((g, i) => {
    if (i >= s.layers.length || !g) return;
    const cleared = before[i] & g;
    let effect: string;
    if (cleared) effect = `, which clears ${letters(cleared)}`;
    else if (before[i]) effect = ", not the needed right";
    else effect = w.start[i] ? ", already granted lower in the path" : `, but layer ${i + 1} does not check ${s.access}`;
    parts.push(`layer ${i + 1}'s rule grants ${letters(g)}${effect}`);
  });
  let t = `At ${fullPath(st.key)}: ${parts.length ? parts.join("; ") : "no rule"}.`;
  const last = s.step === w.steps.length;
  if (last && w.allowed) t += ` Every layer's mask is empty, so the walk stops: allowed.`;
  else if (last) t += ` This is the real root and ${layerList(st.masks.map((m, i) => (m ? i : -1)).filter((i) => i >= 0))} still ${st.masks.filter(Boolean).length === 1 ? "needs" : "need"} ${s.access}: EACCES.`;
  else {
    const left = st.masks.map((m, i) => (m ? i : -1)).filter((i) => i >= 0);
    t += ` ${layerList(left).replace(/^l/, "L")} still ${left.length === 1 ? "needs" : "need"} ${s.access}; move up to the parent.`;
  }
  return t;
}

const errText = (e: number) => (e === 0 ? "allowed (0)" : e === 13 ? "EACCES (errno 13)" : `errno ${e}`);

/** The model's answer with its reason, and the kernel's recorded answer. */
export function answer(s: State, o: Outcome): string {
  let model: string;
  let tone: string;
  if (o.kind === "setup") {
    model = `setup fails, ${o.error.errno}`;
    tone = "fail";
  } else {
    model = errText(o.errno);
    tone = o.errno ? "fail" : "pass";
  }
  const i = matchScenario(s.layers);
  const k = recorded(s.layers, s.file, s.access);
  let rec: string;
  if (i < 0) rec = `${KERNEL}: not recorded for this edited ruleset`;
  else if (!k) rec = `${KERNEL}: not recorded (the experiment opened files for read and write only)`;
  else if (typeof k.errno === "string") {
    const n = Number(k.errno.match(/Errno (\d+)/)?.[1]);
    const same = o.kind === "setup" && ((n === 22 && o.error.errno === "EINVAL") || (n === 42 && o.error.errno === "ENOMSG"));
    rec = `${KERNEL} recorded: landlock_add_rule failed with errno ${n}${same ? ", the same" : ", different"}`;
  } else {
    rec = `${KERNEL} recorded: <b>${errText(k.errno)}</b>${o.kind === "walk" && k.errno === o.errno ? ", the same" : ", different"}`;
  }
  return `<span class="nll-model">Model: <b data-tone="${tone}">${esc(model)}</b></span><span class="nll-rec">${rec}</span>`;
}

const layerCls = (i: number) => `nll-L${i}`;

/** The editor: one row per dentry of the tree, three rights per layer. */
export function grid(s: State): string {
  const head1 = Array.from({ length: MAX_LAYERS }, (_, i) => `<th colspan="3" scope="colgroup" class="nll-lh ${layerCls(i)}">Layer ${i + 1}</th>`).join("");
  const head2 = Array.from({ length: MAX_LAYERS }, (_, i) => RIGHTS.map((r, j) => `<th scope="col" class="nll-rh ${layerCls(i)}${j === 0 ? " nll-first" : ""}" title="${r.name}">${r.letter}</th>`).join("")).join("");
  const box = (name: string, label: string, i: number, bit: number, dir: string | null, j: number) =>
    `<td class="nll-c ${layerCls(i)}${j === 0 ? " nll-first" : ""}"><input type="checkbox" name="${name}" data-layer="${i}" data-bit="${bit}"${dir === null ? "" : ` data-dir="${esc(dir)}"`} aria-label="${esc(label)}" disabled></td>`;
  const handled = Array.from({ length: MAX_LAYERS }, (_, i) => RIGHTS.map((r, j) => box(`h-${i}-${r.letter}`, `Layer ${i + 1} handles ${r.name}`, i, r.bit, null, j)).join("")).join("");
  const rows = TREE.map((n) => {
    const name = `${n.name}${n.dir && n.key !== "/" ? "/" : ""}`;
    const pad = `${(n.depth * 0.9).toFixed(1)}ch`;
    const cells = Array.from({ length: MAX_LAYERS }, (_, i) =>
      RIGHTS.map((r, j) =>
        n.dir ? box(`g-${i}-${r.letter}-${DIRS.indexOf(n.key)}`, `Layer ${i + 1} rule on ${fullPath(n.key)} grants ${r.name}`, i, r.bit, n.key, j) : `<td class="nll-c ${layerCls(i)}${j === 0 ? " nll-first" : ""}"></td>`,
      ).join(""),
    ).join("");
    const label = `<span class="nll-name">${esc(name)}</span>`;
    return `<tr class="nll-row${n.dir ? "" : " nll-isfile"}" data-key="${esc(n.key)}"><th scope="row" class="nll-path"><span style="padding-left:${pad}">${label}</span></th>${cells}</tr>`;
  }).join("");
  return `<thead><tr><th rowspan="2" scope="col" class="nll-pathh">Path</th>${head1}</tr><tr>${head2}</tr></thead><tbody><tr class="nll-handled"><th scope="row" class="nll-path">handles</th>${handled}</tr>${rows}</tbody>`;
}

/** Row and cell marks for the grid at this state: the walk's path, its position, and a failed setup call. */
export function gridMarks(s: State, o: Outcome): { rows: Record<string, string[]>; bad: { layer: number; dir: string | null } | null } {
  const rows: Record<string, string[]> = {};
  const add = (k: string, c: string) => (rows[k] ??= []).push(c);
  if (o.kind === "walk" && !o.walk.unchecked) {
    o.walk.steps.forEach((st, i) => {
      if (i + 1 === s.step) add(st.key, "is-cur");
      else if (i + 1 < s.step) add(st.key, "is-seen");
      else add(st.key, "is-ahead");
    });
  }
  add(s.file, "is-target");
  return { rows, bad: o.kind === "setup" ? { layer: o.error.layer, dir: o.error.dir } : null };
}

/** Puts the state into a grid's checkboxes and row classes; works on the build's markup (in the client) or a parsed copy. */
export function applyGrid(table: HTMLTableElement, s: State, o: Outcome): void {
  const marks = gridMarks(s, o);
  for (const input of table.querySelectorAll<HTMLInputElement>("input[type=checkbox]")) {
    const i = Number(input.dataset.layer);
    const bit = Number(input.dataset.bit);
    const dir = input.dataset.dir;
    const l = s.layers[i];
    input.checked = !!l && (dir === undefined ? (l.handled & bit) !== 0 : ((l.rules[dir] ?? 0) & bit) !== 0);
    const bad = marks.bad && marks.bad.layer === i && (marks.bad.dir ?? undefined) === dir;
    input.closest("td")!.classList.toggle("nll-bad", !!bad);
  }
  for (const tr of table.querySelectorAll<HTMLTableRowElement>("tr.nll-row")) {
    const cls = marks.rows[tr.dataset.key!] ?? [];
    for (const c of ["is-cur", "is-seen", "is-ahead", "is-target"]) tr.classList.toggle(c, cls.includes(c));
  }
}

function maskCell(start: number, rule: number, mask: number, inLayers: boolean): string {
  if (!inLayers) return "";
  const r = rule ? `<span class="nll-rule">rule ${letters(rule)}</span>` : "";
  if (!start) return `${r}<span class="nll-na">not handled</span>`;
  return `${r}<span class="${mask ? "nll-need" : "nll-done"}">${mask ? `needs ${letters(mask)}` : "granted"}</span>`;
}

/** The walk table's body: the masks before the walk, then one row per dentry; rows past the step keep their space but stay hidden. */
export function walkRows(s: State, o: Outcome): string {
  const cells = (f: (i: number) => string) => Array.from({ length: MAX_LAYERS }, (_, i) => `<td class="${layerCls(i)}">${f(i)}</td>`).join("");
  if (o.kind === "setup") return `<tr><td></td><td class="nll-msg" colspan="${1 + MAX_LAYERS}">No walk: setup stops at the failing call.</td></tr>`;
  const w = o.walk;
  if (w.unchecked) return `<tr><td></td><td class="nll-msg" colspan="${1 + MAX_LAYERS}">No walk: no layer handles ${s.access}.</td></tr>`;
  const n = s.layers.length;
  const start = `<tr class="${s.step === 0 ? "is-cur" : ""}"><td>0</td><td class="nll-dentry">start</td>${cells((i) => maskCell(w.start[i] ?? 0, 0, w.start[i] ?? 0, i < n))}</tr>`;
  const rows = w.steps
    .map((st, k) => {
      const cls = k + 1 === s.step ? "is-cur" : k + 1 > s.step ? "is-later" : "";
      return `<tr class="${cls}"${k + 1 > s.step ? ' aria-hidden="true"' : ""}><td>${k + 1}</td><td class="nll-dentry">${esc(fullPath(st.key))}</td>${cells((i) => maskCell(w.start[i] ?? 0, st.rules[i] ?? 0, st.masks[i] ?? 0, i < n))}</tr>`;
    })
    .join("");
  return start + rows;
}

export function walkHead(): string {
  return `<tr><th scope="col">#</th><th scope="col">Dentry</th>${Array.from({ length: MAX_LAYERS }, (_, i) => `<th scope="col" class="${layerCls(i)}">Layer ${i + 1}</th>`).join("")}</tr>`;
}

const ns = (v: number) => `${Math.round(v).toLocaleString("en-US")} ns`;

/** The measured cost readout for a number of layers. */
export function costRows(layers: number): string {
  const get = (d: number, l: number, r: "root" | "leaf") => COST.find((c) => c[0] === d && c[1] === l && c[2] === r)![3];
  return [1, 4, 16, 64]
    .map((d) => {
      const none = get(d, 0, "root");
      const leaf = get(d, layers, "leaf");
      const root = get(d, layers, "root");
      return `<tr><th scope="row">${d}</th><td>${ns(none)}</td><td>${ns(leaf)}<small>${benchChecks(d, "leaf")} dentries</small></td><td>${ns(root)}<small>${benchChecks(d, "root")} dentries</small></td></tr>`;
    })
    .join("");
}

export function caption(): string {
  return `The tree and the six rulesets are the ones matrix.py ran on ${KERNEL} (Landlock ABI 7); the recorded answer is what open(2) returned there. The walk is the kernel's rule run in the browser, so an edited ruleset is computed, not recorded. The costs are medians of 5 runs of 100,000 open+close calls of /tmp/llb/d1/.../dN/f on 4 vCPU Xeon 2.1 GHz (llbench.c), with every layer handling read and write and granting read at the leaf directory or at /. Under each cost is the number of dentries the walk checks there.`;
}

const pressed = (on: boolean) => `aria-pressed="${on}"`;

export function render(props: Props = {}): string {
  const key = presetKey(props.preset);
  const s = initialState(props);
  const o = decide(s.layers, s.file, s.access);
  const options =
    SCENARIOS.map((sc, i) => `<option value="${i}"${PRESETS.find((p) => p.key === key)!.scenario === i ? " selected" : ""}>S${i + 1}: ${esc(sc.name)}</option>`).join("") + `<option value="edited" hidden>Edited ruleset</option>`;
  const files = TREE.filter((n) => !n.dir)
    .sort((a, b) => (a.name < b.name ? -1 : 1))
    .map((n) => `<button type="button" name="file" value="${esc(n.key)}" ${pressed(n.key === s.file)} disabled>${fileName(n.key)}</button>`)
    .join("");
  const acc = ACCESSES.map((a) => `<button type="button" name="access" value="${a}" ${pressed(a === s.access)} disabled>${a}</button>`).join("");
  const nl = Array.from({ length: MAX_LAYERS }, (_, i) => `<button type="button" name="layers" value="${i + 1}" ${pressed(i + 1 === s.layers.length)} disabled>${i + 1}</button>`).join("");
  const cl = COST_LAYERS.map((l) => `<button type="button" name="cost" value="${l}" ${pressed(l === 1)} disabled>${l}</button>`).join("");
  // The grid's checkboxes and marks are set here the same way the client sets them.
  const gridHtml = markGrid(grid(s), s, o);
  return `<figure class="nll" data-preset="${key}" data-layers="${s.layers.length}" aria-label="Landlock path walk">
<div class="nll-controls">
<label class="nll-scen"><span>Ruleset</span><select name="scenario" disabled>${options}</select></label>
<span class="nll-group" role="group" aria-label="File"><span>File</span>${files}</span>
<span class="nll-group" role="group" aria-label="Access"><span>Access</span>${acc}</span>
<span class="nll-group" role="group" aria-label="Number of layers"><span>Layers</span>${nl}</span>
</div>
<div class="nll-scroll"><table class="nll-grid" data-part="grid">${gridHtml}</table></div>
<p class="nll-answer" data-part="answer" aria-live="polite">${answer(s, o)}</p>
<div class="nll-nav">
<button type="button" name="reset" disabled>Reset</button><button type="button" name="step" disabled>Step</button><button type="button" name="all" disabled>Show all</button>
<output name="step">${esc(stepLabel(o, s.step))}</output>
</div>
<p class="nll-say" data-part="say">${esc(narration(s, o))}</p>
<div class="nll-scroll"><table class="nll-walk"><thead>${walkHead()}</thead><tbody data-part="walk">${walkRows(s, o)}</tbody></table></div>
<div class="nll-cost">
<p class="nll-costhead"><span>Measured on ${KERNEL}: open+close by path depth, layers</span><span class="nll-group" role="group" aria-label="Layers in the benchmark">${cl}</span></p>
<div class="nll-scroll"><table class="nll-costt"><thead><tr><th scope="col">Depth</th><th scope="col">No ruleset</th><th scope="col">Rule on leaf dir</th><th scope="col">Rule on /</th></tr></thead><tbody data-part="cost">${costRows(1)}</tbody></table></div>
</div>
<figcaption>${esc(caption())}</figcaption>
</figure>`;
}

/**
 * The build has no DOM, so it sets the checked boxes and row marks by
 * rewriting the markup grid() made, using the same gridMarks the client uses.
 */
function markGrid(html: string, s: State, o: Outcome): string {
  const marks = gridMarks(s, o);
  html = html.replace(/<input type="checkbox" name="[^"]*" data-layer="(\d)" data-bit="(\d)"(?: data-dir="([^"]*)")?/g, (m, li: string, bi: string, dir?: string) => {
    const l = s.layers[Number(li)];
    const bit = Number(bi);
    const d = dir === undefined ? undefined : dir.replace(/&amp;/g, "&");
    const on = !!l && (d === undefined ? (l.handled & bit) !== 0 : ((l.rules[d] ?? 0) & bit) !== 0);
    return on ? `${m} checked` : m;
  });
  html = html.replace(/<tr class="nll-row([^"]*)" data-key="([^"]*)">/g, (_m, extra: string, k: string) => {
    const cls = marks.rows[k] ?? [];
    return `<tr class="nll-row${extra}${cls.length ? " " + cls.join(" ") : ""}" data-key="${k}">`;
  });
  if (marks.bad) {
    const b = marks.bad;
    html = html.replace(/<td class="(nll-c [^"]*)"><input type="checkbox" name="[^"]*" data-layer="(\d)" data-bit="\d"( data-dir="[^"]*")?/g, (m, cls: string, li: string, dirAttr?: string) => {
      const dir = dirAttr ? dirAttr.slice(11, -1) : null;
      return Number(li) === b.layer && dir === b.dir ? m.replace(`class="${cls}"`, `class="${cls} nll-bad"`) : m;
    });
  }
  return html;
}

// Markup for the user-namespace capability walk. The build renders the
// preset's caller and operation at the first step with the controls disabled;
// the client redraws the same parts from these functions as the reader picks
// a caller or an operation and steps through the walk.

import { esc } from "../../shared/format";
import { CALLERS, ERRNAME, inside, NS, NS_ORDER, OPS, PRESETS, presetKey, recorded, run, type NsName, type Outcome } from "./model";

export interface Props {
  preset?: unknown;
}

export const BOX = { w: 160, h: 50 };
const POS: Record<NsName, { x: number; y: number }> = {
  init: { x: 120, y: 4 },
  U1: { x: 10, y: 68 },
  W: { x: 230, y: 68 },
  U2: { x: 10, y: 132 },
};
export const VIEW = { w: 400, h: 186 };

const cx = (n: NsName) => POS[n].x + BOX.w / 2;

/** The namespace tree: the caller's namespace, the target, the namespace the current step looks at, and those already looked at. */
export function treeSvg(o: Outcome, step: number): string {
  const seen = new Set<NsName>();
  for (let i = 0; i <= step; i++) {
    const n = o.steps[i].ns;
    if (n) seen.add(n);
  }
  const cur = o.steps[step];
  const target = o.op.target;
  const edges = NS_ORDER.filter((n) => NS[n].parent)
    .map((n) => {
      const p = NS[n].parent!;
      const y0 = POS[p].y + BOX.h;
      const y1 = POS[n].y;
      const ym = (y0 + y1) / 2;
      return `<path class="nsc-edge" d="M${cx(p)} ${y0} V${ym} H${cx(n)} V${y1}"/>`;
    })
    .join("");
  const nodes = NS_ORDER.map((n) => {
    const ns = NS[n];
    const { x, y } = POS[n];
    const cls = ["nsc-node"];
    if (cur.ns === n) cls.push("is-cur", `tone-${cur.tone}`);
    else if (seen.has(n)) cls.push("is-seen");
    const tags = [n === o.caller.ns ? "caller" : "", n === target ? "target" : ""].filter(Boolean);
    const tag = tags.length ? `<text class="nsc-tag" x="${x + BOX.w - 7}" y="${y + 16}" text-anchor="end">${tags.join(", ")}</text>` : "";
    const callerBar = n === o.caller.ns ? `<rect class="nsc-callerbar" x="${x}" y="${y}" width="5" height="${BOX.h}" rx="2"/>` : "";
    const targetRing = n === target ? `<rect class="nsc-target" x="${x - 3.5}" y="${y - 3.5}" width="${BOX.w + 7}" height="${BOX.h + 7}" rx="7"/>` : "";
    return `<g class="${cls.join(" ")}">${targetRing}<rect class="nsc-box" x="${x}" y="${y}" width="${BOX.w}" height="${BOX.h}" rx="5"/>${callerBar}<text class="nsc-name" x="${x + 11}" y="${y + 16}">${n}<tspan class="nsc-dim"> level ${ns.level}</tspan></text>${tag}<text class="nsc-line" x="${x + 11}" y="${y + 31}">owner kuid ${ns.owner}</text><text class="nsc-line" x="${x + 11}" y="${y + 44}">uid_map ${esc(ns.map)}</text></g>`;
  }).join("");
  return `${edges}${nodes}`;
}

const errText = (e: number) => `${ERRNAME[e]}${e ? ` (errno ${e})` : " (0)"}`;

/** The model's answer and the kernel's recorded one. */
export function answer(o: Outcome): string {
  const k = recorded(o.caller.key, o.op.key);
  const tone = o.errno === 0 ? "pass" : "fail";
  const rec =
    k === undefined
      ? `<span class="nsc-rec">Linux 6.18: not recorded for this caller</span>`
      : `<span class="nsc-rec">Linux 6.18 recorded: <b>${errText(k)}</b>${k === o.errno ? ", the same" : ", different"}</span>`;
  return `<span class="nsc-model">Model: <b data-tone="${tone}">${errText(o.errno)}</b></span>${rec}`;
}

/** The caller's credentials. */
export function cred(o: Outcome): string {
  const c = o.caller;
  const uid = inside(c.ns, c.euid);
  const uidText = c.ns === "init" ? `kuid ${c.euid}` : `kuid ${c.euid} (uid ${uid ?? "unmapped"} in ${c.ns})`;
  return `<div><dt>User namespace</dt><dd>${c.ns}, level ${NS[c.ns].level}</dd></div><div><dt>euid</dt><dd>${uidText}</dd></div><div class="nsc-wide"><dt>Effective capabilities</dt><dd>${esc(c.caps)}</dd></div><div class="nsc-wide"><dt>Set up by</dt><dd>${esc(c.how)}</dd></div>`;
}

/** Every step of the walk; those after the current one keep their space but stay hidden. */
export function stepRows(o: Outcome, step: number): string {
  return o.steps
    .map((s, i) => {
      const cls = ["nsc-step", i === step ? "is-cur" : "", i > step ? "is-later" : ""].filter(Boolean).join(" ");
      return `<li class="${cls}" data-tone="${s.tone}"${i > step ? ' aria-hidden="true"' : ""}><span class="nsc-rule">${esc(s.rule)}</span><span class="nsc-text">${esc(s.text)}</span></li>`;
    })
    .join("");
}

export const stepLabel = (o: Outcome, step: number) => `Step ${step + 1} of ${o.steps.length}`;

export function caption(): string {
  return "The user namespace tree that nscap.c built on Linux 6.18.44 (Firecracker VM). The walk runs the kernel's rules in the browser: setns(CLONE_NEWUSER) needs CAP_SYS_ADMIN in the target, found by cap_capable walking from the target toward init; a file check uses a capability only in the caller's own namespace, and only for an inode whose uid and gid are mapped there. The recorded answer is what the kernel returned for the same caller and operation.";
}

const options = (items: { key: string; label: string }[], selected: string) =>
  items.map((x) => `<option value="${esc(x.key)}"${x.key === selected ? " selected" : ""}>${esc(x.label)}</option>`).join("");

export function render(props: Props = {}): string {
  const p = PRESETS.find((x) => x.key === presetKey(props.preset))!;
  const o = run(p.caller, p.op);
  return `<figure class="nsc" data-preset="${p.key}" aria-label="Capability check across user namespaces">
<div class="nsc-controls">
<label><span>Caller</span><select name="caller" disabled>${options(CALLERS, p.caller)}</select></label>
<label><span>Operation</span><select name="op" disabled>${options(OPS, p.op)}</select></label>
</div>
<p class="nsc-answer" data-part="answer" aria-live="polite">${answer(o)}</p>
<div class="nsc-main">
<svg class="nsc-tree" data-part="tree" viewBox="0 0 ${VIEW.w} ${VIEW.h}" role="img" aria-label="User namespace tree: init with children U1 and W; U2 under U1">${treeSvg(o, 0)}</svg>
<dl class="nsc-cred" data-part="cred">${cred(o)}</dl>
</div>
<div class="nsc-nav">
<button type="button" name="reset" disabled>Reset</button><button type="button" name="step" disabled>Step</button><button type="button" name="all" disabled>Show all</button>
<output name="step">${stepLabel(o, 0)}</output>
</div>
<ol class="nsc-steps" data-part="steps">${stepRows(o, 0)}</ol>
<ul class="nsc-legend" aria-hidden="true"><li><i class="nsc-sw nsc-sw-caller"></i>caller's namespace</li><li><i class="nsc-sw nsc-sw-target"></i>target</li><li><i class="nsc-sw nsc-sw-cur"></i>looked at now</li><li><i class="nsc-sw nsc-sw-seen"></i>looked at before</li></ul>
<figcaption>${esc(caption())}</figcaption>
</figure>`;
}

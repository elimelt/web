// Markup for the openat access-path figure. The build renders the preset's
// setup with the controls disabled; the client redraws the result and the
// stage list from these functions when the reader changes a control.

import { esc } from "../../shared/format";
import { allSetups, ERRNO_NUM, openat, presetKey, PRESETS, recorded, type Outcome, type Setup } from "./model";
import { KERNEL } from "./data";

export interface Props {
  preset?: unknown;
}

/** Number of recorded kernel results the model reproduces (all of ap.c's setups). */
export const RECORDED_COUNT = allSetups().length;

export type Key = keyof Setup;

interface Group {
  key: Key;
  label: string;
  opts: [string, string][];
}

export const GROUPS: Group[] = [
  { key: "caller", label: "Caller", opts: [["user", "uid 1000"], ["dac", "uid 1000 + CAP_DAC_READ_SEARCH"], ["root", "root, all caps"]] },
  { key: "access", label: "Open for", opts: [["read", "O_RDONLY"], ["write", "O_WRONLY"]] },
  { key: "dir", label: "Directory d", opts: [["0755", "0755"], ["0700", "0700"]] },
  { key: "file", label: "File f", opts: [["0644", "0644"], ["0600", "0600"], ["missing", "missing"]] },
  { key: "seccomp", label: "seccomp", opts: [["off", "off"], ["on", "openat: ERRNO(EPERM)"]] },
  { key: "landlock", label: "Landlock", opts: [["off", "off"], ["on", "rule only on /tmp/ap/other"]] },
];

/** The value a control shows for a setup field: booleans as on/off. */
export function valueOf(s: Setup, key: Key): string {
  const v = s[key];
  return typeof v === "boolean" ? (v ? "on" : "off") : v;
}

/** Applies a control's value to a setup. */
export function apply(s: Setup, key: Key, value: string): Setup {
  const next = { ...s } as Record<Key, unknown>;
  next[key] = key === "seccomp" || key === "landlock" ? value === "on" : value;
  return next as unknown as Setup;
}

export function controls(s: Setup, listId: string): string {
  return GROUPS.map(
    (g) =>
      `<div class="acp-group" role="group" aria-label="${esc(g.label)}"><span class="acp-glabel" aria-hidden="true">${esc(g.label)}</span><span class="acp-opts">${g.opts
        .map(
          ([v, text]) =>
            `<button type="button" name="${g.key}" value="${v}" aria-pressed="${valueOf(s, g.key) === v}" aria-controls="${listId}" disabled>${esc(text)}</button>`,
        )
        .join("")}</span></div>`,
  ).join("");
}

const errnoText = (e: Outcome["errno"]) => (e === "OK" ? "opened" : e);

export function result(s: Setup, o: Outcome): string {
  const failed = o.stages.find((x) => x.status === "deny");
  const head =
    o.errno === "OK"
      ? `<span class="acp-code">fd</span><span class="acp-num">openat returns a file descriptor</span>`
      : `<span class="acp-code">${o.errno}</span><span class="acp-num">openat returns −1, errno ${ERRNO_NUM[o.errno]}</span>`;
  const where = failed ? `Fails at ${esc(failed.what)} (${esc(failed.where)}).` : "Every check passes.";
  const k = recorded(s);
  const same = k === o.errno;
  const rec = `${KERNEL.replace(/\.\d+$/, "")}: ${errnoText(k)}.${same ? " The model gives the same." : ` The model gives ${errnoText(o.errno)}.`}`;
  return `<p class="acp-errno" data-tone="${o.errno === "OK" ? "good" : "bad"}">${head}</p><p class="acp-where">${where}</p><p class="acp-rec" data-same="${same}">${esc(rec)}</p>`;
}

const STAGE_NO: Record<string, string> = { seccomp: "1", lookup: "3", open: "4", landlock: "5" };
const BADGE = { pass: "pass", deny: "deny", skip: "not reached" };

export function stages(o: Outcome): string {
  return o.stages
    .map((st) => {
      const no = STAGE_NO[st.key] ?? "2";
      return `<li class="acp-stage" data-status="${st.status}"><span class="acp-no">${no}</span><span class="acp-badge">${BADGE[st.status]}</span><span class="acp-what"><code>${esc(st.where)}</code> ${esc(st.what)}</span><span class="acp-detail">${esc(st.detail)}</span></li>`;
    })
    .join("");
}

export function caption(): string {
  return `The checks the kernel makes for openat("/tmp/ap/d/f") in order, computed in the page from the kernel's rules: the seccomp filter from ap.c run by a small cBPF interpreter, generic_permission for the path walk and may_open, and Landlock's file_open hook. Every directory and f are owned by root:root; / and /tmp/ap are 0755, /tmp is 1777. The ${KERNEL} line is what ap.c recorded for the same setup; the model matches all ${RECORDED_COUNT} recorded setups.`;
}

export function render(props: Props = {}): string {
  const key = presetKey(props.preset);
  const p = PRESETS.find((x) => x.key === key)!;
  const s = p.setup;
  const o = openat(s);
  const listId = "acp-stages";
  const options =
    PRESETS.map((x) => `<option value="${x.key}"${x.key === key ? " selected" : ""}>${esc(x.label)}</option>`).join("") +
    `<option value="custom" hidden>Your setup</option>`;
  return `<figure class="acp" data-preset="${key}" aria-label="openat permission checks">
<div class="acp-top"><label class="acp-preset"><span>Example</span><select name="preset" disabled>${options}</select></label></div>
<div class="acp-controls" data-part="controls">${controls(s, listId)}</div>
<div class="acp-result" data-part="result" aria-live="polite">${result(s, o)}</div>
<ol class="acp-stages" data-part="stages" id="${listId}" aria-label="Checks in order">${stages(o)}</ol>
<figcaption>${esc(caption())}</figcaption>
</figure>`;
}

// Markup for the stack-smashing frame figure: a vertical x86-64 stack frame,
// high addresses on top, whose bytes the reader's payload fills from the buffer
// upward. The build renders a quiet starting state; the client redraws the
// frame, the mitigation switches and the verdict after every edit.

import { esc } from "../../shared/format";
import {
  BUFFER_END,
  CANARY_END,
  CANARY_START,
  DEFAULT_MIT,
  FRAME_BYTES,
  RBP_START,
  RET_END,
  RET_START,
  bytesOf,
  evaluate,
  regionAt,
  type Mitigations,
  type Payload,
  type Region,
  type Verdict,
} from "./model";

// Two layouts with the same rows: the desktop one, and a narrower one for
// phones whose viewBox is about as wide as the phone's column, so its text is
// drawn near its nominal size instead of shrinking with a 460-wide frame.
export interface Geo {
  w: number;
  colx: number; // left edge of the byte grid
  colw: number; // width of the 8-byte row
}
export const DESKTOP: Geo = { w: 460, colx: 150, colw: 232 };
export const PHONE: Geo = { w: 302, colx: 84, colw: 144 };
export const ROW = 15; // px per byte row
export const TOP = 14;

export const rowY = (offset: number): number => TOP + (FRAME_BYTES - 8 - offset) / 8 * ROW;
export const H = rowY(0) + ROW + 8;

const REGION_LABEL: Record<Region, string> = {
  buffer: "char buf[16]",
  pad: "alignment",
  canary: "stack canary",
  rbp: "saved rbp",
  ret: "return address",
  caller: "caller's frame",
};
const REGION_COLOR: Record<Region, string> = {
  buffer: "var(--fig-blue)",
  pad: "var(--gray)",
  canary: "var(--fig-green)",
  rbp: "var(--fig-purple)",
  ret: "var(--fig-orange)",
  caller: "var(--gray)",
};

const OUTCOME_LABEL = {
  returned: "Function returns normally",
  canary_abort: "Aborted: stack smashing detected",
  shadow_abort: "Aborted: shadow stack mismatch",
  crash_segv: "Crash: segmentation fault",
  ran_payload_code: "Control transferred to the payload",
} as const;

const REGIONS: { region: Region; start: number; end: number }[] = [
  { region: "caller", start: RET_END, end: FRAME_BYTES },
  { region: "ret", start: RET_START, end: RET_END },
  { region: "rbp", start: RBP_START, end: RET_START },
  { region: "canary", start: CANARY_START, end: CANARY_END },
  { region: "pad", start: BUFFER_END, end: CANARY_START },
  { region: "buffer", start: 0, end: BUFFER_END },
];

const hex = (b: number): string => b.toString(16).padStart(2, "0");

function frameSvg(payload: Payload, mit: Mitigations, v: Verdict, g: Geo): string {
  const { colx: COLX, colw: COLW } = g;
  const BYTEW = COLW / 8;
  const bytes = bytesOf(payload);
  const out: string[] = [];
  out.push(`<text class="ssf-addr" x="${COLX + COLW}" y="${TOP - 3}" text-anchor="end">high addresses</text>`);
  out.push(`<text class="ssf-addr" x="${COLX + COLW}" y="${H - 2}" text-anchor="end">low addresses</text>`);
  for (const { region, start, end } of REGIONS) {
    // Canary row collapses to a thin gap when the canary is off.
    const present = region !== "canary" || mit.canary;
    const yTop = rowY(end - 8);
    const yBot = rowY(start) + ROW;
    const color = REGION_COLOR[region];
    if (present) {
      out.push(`<rect class="ssf-region ssf-${region}" x="${COLX}" y="${yTop}" width="${COLW}" height="${yBot - yTop}" style="stroke:${color}"/>`);
      const label = region === "canary" && !mit.canary ? "" : REGION_LABEL[region];
      out.push(`<text class="ssf-label" x="${COLX - 8}" y="${(yTop + yBot) / 2 + 4}" text-anchor="end" style="fill:${color}">${esc(label)}</text>`);
    }
    // Byte cells for the overwritten region (only where a byte was written).
    for (let off = start; off < end; off++) {
      if (off >= bytes.length) continue;
      const r = region === "canary" && !mit.canary ? "pad" : regionAt(off);
      const x = COLX + (off % 8) * BYTEW;
      const y = rowY(off);
      const danger = (r === "canary" && mit.canary) || r === "ret" || r === "rbp";
      out.push(`<rect class="ssf-byte${danger ? " ssf-danger" : ""}" x="${x}" y="${y}" width="${BYTEW}" height="${ROW}" style="fill:${REGION_COLOR[r]}"/>`);
      out.push(`<text class="ssf-bytehex" x="${x + BYTEW / 2}" y="${y + ROW - 4}" text-anchor="middle">${hex(bytes[off])}</text>`);
    }
  }
  // The write frontier.
  if (bytes.length > 0 && bytes.length <= FRAME_BYTES) {
    const y = rowY(bytes.length - 1);
    out.push(`<line class="ssf-frontier" x1="${COLX}" x2="${COLX + COLW}" y1="${y}" y2="${y}"/>`);
    out.push(`<text class="ssf-reach" x="${COLX + COLW + 6}" y="${y + 5}">wrote ${bytes.length} bytes</text>`);
  }
  // Return-address verdict marker.
  const retY = rowY(RET_START) + (rowY(RET_END - 8) + ROW - rowY(RET_START)) / 2;
  const mark = v.outcome === "ran_payload_code" ? "ssf-pwn" : v.outcome === "returned" ? "ssf-ok" : "ssf-stop";
  out.push(`<text class="ssf-verdictmark ${mark}" x="${COLX + COLW + 6}" y="${retY + 4}">${v.outcome === "ran_payload_code" ? "◆" : v.outcome === "returned" ? "✓" : "✕"}</text>`);
  return out.join("");
}

export function svg(payload: Payload, mit: Mitigations): string {
  const v = evaluate(payload, mit);
  const one = (g: Geo, cls: string, aria: string) =>
    `<svg class="ssf-svg ${cls}" viewBox="0 0 ${g.w} ${H}" style="aspect-ratio:${g.w}/${H}" ${aria}>${frameSvg(payload, mit, v, g)}</svg>`;
  // Both layouts are in the markup; CSS shows one. Only the desktop copy is
  // announced, so a screen reader reads the frame once.
  const label = `role="img" aria-label="${esc(describe(payload, mit, v))}"`;
  return one(DESKTOP, "ssf-wide", label) + one(PHONE, "ssf-narrow", `aria-hidden="true"`);
}

function describe(payload: Payload, mit: Mitigations, v: Verdict): string {
  const on = (["canary", "nx", "shadowStack", "aslr"] as const).filter((k) => mit[k]);
  return `A ${bytesOf(payload).length}-byte overflow with mitigations ${on.length ? on.join(", ") : "none"} on. Outcome: ${OUTCOME_LABEL[v.outcome]}. ${v.why}`;
}

function switches(mit: Mitigations, disabled: boolean): string {
  const d = disabled ? " disabled" : "";
  const row = (name: keyof Mitigations, label: string) =>
    `<label class="ssf-switch"><input type="checkbox" name="${name}"${mit[name] ? " checked" : ""}${d}> ${esc(label)}</label>`;
  return `<fieldset class="ssf-mit"><legend>Mitigations</legend>${row("canary", "Stack canary")}${row("nx", "NX stack")}${row("shadowStack", "Shadow stack")}${row("aslr", "ASLR")}</fieldset>`;
}

export function verdictBox(payload: Payload, mit: Mitigations): string {
  const v = evaluate(payload, mit);
  const cls = v.outcome === "ran_payload_code" ? "ssf-v-pwn" : v.outcome === "returned" ? "ssf-v-ok" : "ssf-v-stop";
  return `<p class="ssf-verdict ${cls}" data-part="verdict" aria-live="polite"><b>${esc(OUTCOME_LABEL[v.outcome])}.</b> ${esc(v.why)}</p>`;
}

export function render(props: { caption?: string } = {}): string {
  const payload: Payload = { fill: new Array(8).fill(0x41), target: "none" };
  const mit = { ...DEFAULT_MIT };
  return `<figure class="stack-smash-frame">
<div class="ssf-controls">
<div class="ssf-payload"><span class="ssf-payhead">Overflow payload <form class="ssf-mode" onsubmit="return false"><label><input type="radio" name="mode" value="text" checked disabled> text</label><label><input type="radio" name="mode" value="hex" disabled> hex</label></form></span>
<label><span class="ssf-vh">bytes</span><input type="text" name="payload" value="AAAAAAAA" spellcheck="false" autocomplete="off" disabled></label></div>
<label class="ssf-target">Overwrite the return address with
<select name="target" disabled><option value="none">nothing (stop early)</option><option value="junk">junk bytes</option><option value="win">address of existing code</option><option value="stack">address of the buffer (shellcode)</option></select></label>
<span class="ssf-presets"><span class="ssf-plabel">Try:</span><button type="button" name="preset" value="fill" disabled>Fill the buffer</button><button type="button" name="preset" value="junk" disabled>Smash the return</button><button type="button" name="preset" value="win" disabled>Return to code</button><button type="button" name="preset" value="shell" disabled>Shellcode</button></span>
${switches(mit, true)}
</div>
<div class="ssf-plot" data-part="plot">${svg(payload, mit)}</div>
${verdictBox(payload, mit)}
${props.caption ? `<figcaption>${esc(props.caption)}</figcaption>` : ""}
</figure>`;
}

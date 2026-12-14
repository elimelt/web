// Markup for the classic BPF stepper. The left column lists tcpdump's program
// with the instructions executed so far marked and the current one
// highlighted; the right column shows A and X and a hex dump of the packet
// with its headers shaded and the bytes the current load read outlined.
// Below, a sentence explains the step, and at the end the figure states
// whether the kernel's packet socket received the packet.

import { esc } from "../../shared/format";
import { DATA } from "./data";
import { bytesOf, disasm, explain, regions, run, type Insn, type Step } from "./model";

export interface Props {
  /** Index of the packet to start on. */
  packet?: string | number;
  caption?: string;
}

export interface State {
  packet: number;
  /** Number of instructions executed, 0 to the length of the run. */
  step: number;
}

const PROG = DATA.filter as Insn[];

export function stateFrom(props: Props): State {
  const p = Number(props.packet ?? 0);
  return { packet: Number.isInteger(p) && p >= 0 && p < DATA.packets.length ? p : 0, step: 0 };
}

export const stepsOf = (s: State): Step[] => run(PROG, bytesOf(DATA.packets[s.packet].hex));

export function progHtml(s: State): string {
  const steps = stepsOf(s);
  const done = new Set(steps.slice(0, s.step).map((t) => t.pc));
  const cur = s.step > 0 ? steps[s.step - 1].pc : -1;
  const next = s.step < steps.length ? steps[s.step].pc : -1;
  const rows = PROG.map((insn, pc) => {
    const cls = [pc === cur ? "cbs-cur" : "", done.has(pc) && pc !== cur ? "cbs-done" : "", pc === next ? "cbs-next" : ""].filter(Boolean).join(" ");
    return `<li class="${cls}"><span class="cbs-pc">${String(pc).padStart(3, "0")}</span><code>${esc(disasm(insn, pc).replace("\t", "  "))}</code></li>`;
  });
  return `<ol class="cbs-prog" aria-label="Filter program">${rows.join("")}</ol>`;
}

const h32 = (v: number) => `0x${(v >>> 0).toString(16).padStart(8, "0")}`;

export function regsHtml(s: State): string {
  const steps = stepsOf(s);
  const t = s.step > 0 ? steps[s.step - 1] : null;
  const a = t ? t.a : 0, x = t ? t.x : 0;
  return `<dl class="cbs-regs"><div><dt>A</dt><dd>${h32(a)}</dd></div><div><dt>X</dt><dd>${x}</dd></div><div><dt>Packet</dt><dd>${bytesOf(DATA.packets[s.packet].hex).length} bytes</dd></div></dl>`;
}

export function hexHtml(s: State): string {
  const pkt = bytesOf(DATA.packets[s.packet].hex);
  const steps = stepsOf(s);
  const t = s.step > 0 ? steps[s.step - 1] : null;
  const read = t?.read ?? null;
  const regs = regions(pkt);
  const regionOf = (i: number) => regs.find((r) => i >= r.from && i < r.to);
  const cells: string[] = [];
  for (let i = 0; i < pkt.length; i++) {
    const r = regionOf(i);
    const hit = read && i >= read[0] && i < read[0] + read[1];
    cells.push(`<span class="cbs-b cbs-${r?.cls ?? "data"}${hit ? " cbs-hit" : ""}">${pkt[i].toString(16).padStart(2, "0")}</span>`);
  }
  if (read && read[0] + read[1] > pkt.length) cells.push(`<span class="cbs-b cbs-past">··</span>`);
  const rows: string[] = [];
  for (let i = 0; i < cells.length; i += 16) rows.push(`<div class="cbs-row"><span class="cbs-off">${i.toString(16).padStart(4, "0")}</span>${cells.slice(i, i + 16).join("")}</div>`);
  const legend = regs.map((r) => `<span><i class="cbs-key cbs-${r.cls}"></i>${esc(r.name)} ${r.from} to ${r.to - 1}</span>`).join("");
  return `<div class="cbs-hex" aria-label="Packet bytes">${rows.join("")}</div><div class="cbs-legend">${legend}</div>`;
}

export function explainHtml(s: State): string {
  const pkt = bytesOf(DATA.packets[s.packet].hex);
  const steps = stepsOf(s);
  if (s.step === 0) return "The filter starts at instruction 0 with A = 0 and X = 0.";
  const t = steps[s.step - 1];
  return esc(`${String(t.pc).padStart(3, "0")}: ${explain(PROG, pkt, t, s.step > 1 ? steps[s.step - 2] : null)}`);
}

export function verdictHtml(s: State): string {
  const steps = stepsOf(s);
  const p = DATA.packets[s.packet];
  if (s.step < steps.length) return `${steps.length} instructions execute for this packet.`;
  const ret = steps[steps.length - 1].ret ?? 0;
  const agree = (ret > 0) === p.kernel;
  return esc(`${ret > 0 ? "Accepted" : "Dropped"} after ${steps.length} instructions. On ${DATA.kernel}, a packet socket with this filter ${p.kernel ? "received" : "did not receive"} the packet${agree ? "" : " (disagrees with the interpreter)"}.`);
}

export function counterText(s: State): string {
  return `${s.step} of ${stepsOf(s).length}`;
}

export function render(props: Props): string {
  const s = stateFrom(props);
  const caption = props.caption ?? "tcpdump's compiled filter for 'udp dst port 53', run instruction by instruction on packets sent through the loopback interface. The interpreter runs in the browser; the kernel result was recorded with the same filter on a packet socket.";
  const options = DATA.packets.map((p, i) => `<option value="${i}"${i === s.packet ? " selected" : ""}>${esc(p.label)}</option>`).join("");
  return `<figure class="cbs" data-state="${esc(JSON.stringify(s))}">
<div class="cbs-controls"><label class="cbs-pick"><span>Packet</span><select name="packet" disabled>${options}</select></label>
<div class="cbs-buttons"><button type="button" name="reset" disabled>Restart</button><button type="button" name="prev" disabled>Back</button><button type="button" name="next" disabled>Step</button><button type="button" name="end" disabled>Run to end</button><output name="counter">${esc(counterText(s))}</output></div></div>
<div class="cbs-grid"><div data-part="prog">${progHtml(s)}</div><div class="cbs-side"><div data-part="regs">${regsHtml(s)}</div><div data-part="hex">${hexHtml(s)}</div></div></div>
<p class="cbs-explain" data-part="explain" aria-live="polite">${explainHtml(s)}</p>
<p class="cbs-verdict" data-part="verdict">${verdictHtml(s)}</p>
<figcaption>${esc(caption)}</figcaption>
</figure>`;
}

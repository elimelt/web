// Markup for the ring buffer figure: the data area as a strip of 8-byte
// cells with the records in it, the three positions beneath it, the controls
// and a log with one line per operation. The build renders the empty ring of
// a preset scenario with the controls disabled; client.ts redraws the same
// parts from these functions.

import { esc } from "../../shared/format";
import { FLAG_NAME, FLAGS, SCENARIO_IDS, SCENARIOS, SIZES, describe, replay, visible, type Flag, type Op, type Ring, type Result } from "./model";

export interface Props {
  /** out-of-order | full-ring | wakeups */
  scenario?: string;
  caption?: string;
}

export interface State {
  scenario: string;
  /** Scripted steps applied so far. */
  step: number;
  /** Every operation applied, scripted or chosen. */
  ops: Op[];
  /** True once a control other than Step has changed the ring. */
  manual: boolean;
  size: number;
  flag: Flag;
  /** Name of the record picked for commit or discard. */
  target: string | null;
}

export function stateFrom(props: Props): State {
  const scenario = props.scenario && SCENARIO_IDS.includes(props.scenario) ? props.scenario : "out-of-order";
  return { scenario, step: 0, ops: [], manual: false, size: 16, flag: "default", target: null };
}

export const run = (s: State): { ring: Ring; results: Result[] } => replay(SCENARIOS[s.scenario].size, s.ops);

const W = 640;
const L = 86;
const R = 10;
const TOP = 22;
const ROW = 40;
const LANE = 21;

const STATE_LABEL: Record<string, string> = { busy: "busy (reserved)", committed: "committed", discarded: "discarded" };

export function ringSvg(ring: Ring, target: string | null): string {
  const cells = ring.size / 8;
  const cw = (W - L - R) / cells;
  const x = (off: number) => L + (off / 8) * cw;
  const mask = ring.size - 1;
  const parts: string[] = [];
  for (let i = 0; i < cells; i++) parts.push(`<rect class="rbs-cell" x="${x(i * 8).toFixed(1)}" y="${TOP}" width="${cw.toFixed(1)}" height="${ROW}"/>`);
  for (let off = 0; off < ring.size; off += 32) parts.push(`<text class="rbs-off" x="${x(off).toFixed(1)}" y="${TOP - 6}">${off}</text>`);
  parts.push(`<text class="rbs-lane" x="${L - 8}" y="${TOP + ROW / 2}">data</text>`);
  for (const rec of visible(ring)) {
    const off = rec.pos & mask;
    const segs: [number, number][] = off + rec.len <= ring.size ? [[off, off + rec.len]] : [[off, ring.size], [0, off + rec.len - ring.size]];
    const sel = rec.state === "busy" && rec.name === target ? " rbs-sel" : "";
    const title = `${rec.name}: ${rec.size}-byte payload, ${rec.len}-byte record at position ${rec.pos}, ${STATE_LABEL[rec.state]}`;
    const body = segs
      .map(([a, b]) => `<rect class="rbs-rec" x="${(x(a) + 1.5).toFixed(1)}" y="${TOP + 3}" width="${(x(b) - x(a) - 3).toFixed(1)}" height="${ROW - 6}" rx="3"/>`)
      .join("");
    const hdr = `<rect class="rbs-hdr" x="${(x(off) + 1.5).toFixed(1)}" y="${TOP + 3}" width="${(cw - 1.5).toFixed(1)}" height="${ROW - 6}" rx="3"/>`;
    const [a, b] = segs.reduce((p, q) => (q[1] - q[0] > p[1] - p[0] ? q : p));
    const label = `<text class="rbs-name" x="${((x(a) + x(b)) / 2 + (a === off ? cw / 2 : 0)).toFixed(1)}" y="${TOP + ROW / 2}">${esc(rec.name)}</text>`;
    parts.push(`<g class="rbs-r rbs-${rec.state}${sel}" data-rec="${esc(rec.name)}"${rec.state === "busy" ? ' role="button" tabindex="0"' : ""}><title>${esc(title)}</title>${body}${hdr}${label}</g>`);
  }
  const lanes: [string, number][] = [["consumer_pos", ring.consumer], ["pending_pos", ring.pending], ["producer_pos", ring.producer]];
  lanes.forEach(([name, pos], i) => {
    const y = TOP + ROW + 16 + i * LANE;
    const px = x(pos & mask);
    const right = px > W - 60;
    parts.push(`<line class="rbs-guide" x1="${L}" x2="${W - R}" y1="${y}" y2="${y}"/>`);
    parts.push(`<text class="rbs-lane" x="${L - 8}" y="${y}">${name.replace("_pos", "")}</text>`);
    parts.push(`<g class="rbs-mark rbs-m${i}"><path d="M${px.toFixed(1)} ${y - 8} l-5 8 h10 z"/><text class="rbs-val" x="${(px + (right ? -8 : 8)).toFixed(1)}" y="${y}" text-anchor="${right ? "end" : "start"}">${pos}</text></g>`);
  });
  const H = TOP + ROW + 16 + 2 * LANE + 10;
  return `<svg class="rbs-svg" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(aria(ring))}">${parts.join("")}</svg>`;
}

function aria(ring: Ring): string {
  const recs = visible(ring).map((r) => `${r.name} at ${r.pos}, ${STATE_LABEL[r.state]}`);
  return `Ring buffer data area of ${ring.size} bytes. consumer_pos ${ring.consumer}, pending_pos ${ring.pending}, producer_pos ${ring.producer}. ${recs.length ? `Records: ${recs.join("; ")}.` : "No records."}`;
}

export function targetOptions(ring: Ring, target: string | null): string {
  const busy = ring.recs.filter((r) => r.state === "busy").sort((a, b) => a.pos - b.pos);
  if (!busy.length) return `<option value="">no busy record</option>`;
  const pick = busy.some((r) => r.name === target) ? target : busy[0].name;
  return busy.map((r) => `<option value="${esc(r.name)}"${r.name === pick ? " selected" : ""}>${esc(r.name)} at ${r.pos}</option>`).join("");
}

export function logHtml(s: State, results: Result[]): string {
  const sc = SCENARIOS[s.scenario];
  const lines = results.map((x) => describe({ size: sc.size }, x));
  const shown = lines.slice(-5);
  const note = !s.manual && s.step > 0 ? sc.steps[s.step - 1].note : s.step === 0 && !s.manual ? sc.intro : "";
  const items = shown.map((t, i) => `<li${i === shown.length - 1 ? ' class="rbs-last"' : ""} value="${lines.length - shown.length + i + 1}">${esc(t)}</li>`).join("");
  return `${note ? `<p class="rbs-note">${esc(note)}</p>` : ""}${items ? `<ol class="rbs-log">${items}</ol>` : ""}`;
}

export function stepLabel(s: State): string {
  const n = SCENARIOS[s.scenario].steps.length;
  return s.manual ? "Steps off until Reset" : s.step >= n ? `Done (${n} steps)` : `Step ${s.step + 1} of ${n}`;
}

const FLAG_LABEL: Record<Flag, string> = { default: "flags = 0", no_wakeup: FLAG_NAME.no_wakeup, force_wakeup: FLAG_NAME.force_wakeup };

export function render(props: Props): string {
  const s = stateFrom(props);
  const { ring, results } = run(s);
  const sc = SCENARIOS[s.scenario];
  const caption = props.caption ?? `BPF ring buffer with a ${sc.size}-byte data area, following __bpf_ringbuf_reserve() and bpf_ringbuf_commit() in Linux 6.17 and libbpf's consumer loop. Each record starts with an 8-byte header holding its length and the busy and discard bits. Click a busy record to pick it for commit or discard.`;
  const scen = SCENARIO_IDS.map((id) => `<button type="button" class="rbs-scen" name="scenario" value="${id}" aria-pressed="${id === s.scenario}" disabled>${esc(SCENARIOS[id].title)}</button>`).join("");
  const sizes = SIZES.map((n) => `<option value="${n}"${n === s.size ? " selected" : ""}>${n} B</option>`).join("");
  const flags = FLAGS.map((f) => `<option value="${f}"${f === s.flag ? " selected" : ""}>${FLAG_LABEL[f]}</option>`).join("");
  return `<figure class="rbs" data-state="${esc(JSON.stringify(s))}">
<div class="rbs-row rbs-scens">${scen}</div>
<div class="rbs-row"><button type="button" name="step" class="rbs-primary" disabled>${stepLabel(s)}</button><button type="button" name="reset" disabled>Reset</button></div>
<div data-part="ring">${ringSvg(ring, s.target)}</div>
<div class="rbs-legend"><span><i class="rbs-key rbs-busy"></i>busy</span><span><i class="rbs-key rbs-committed"></i>committed</span><span><i class="rbs-key rbs-discarded"></i>discarded</span><span><i class="rbs-key rbs-key-hdr"></i>8-byte header</span></div>
<div class="rbs-row rbs-manual">
<span class="rbs-group"><select name="size" aria-label="Payload size" disabled>${sizes}</select><button type="button" name="reserve" disabled>Reserve</button></span>
<span class="rbs-group"><select name="target" aria-label="Busy record" disabled>${targetOptions(ring, s.target)}</select><select name="flag" aria-label="Commit flags" disabled>${flags}</select><button type="button" name="commit" disabled>Commit</button><button type="button" name="discard" disabled>Discard</button></span>
<span class="rbs-group"><button type="button" name="consume" disabled>Consume</button><button type="button" name="jump" disabled title="Write consumer_pos = producer_pos without reading, as a faulty consumer could">Skip consumer ahead</button></span>
</div>
<div data-part="log" class="rbs-logbox" aria-live="polite">${logHtml(s, results)}</div>
<figcaption>${esc(caption)}</figcaption>
</figure>`;
}

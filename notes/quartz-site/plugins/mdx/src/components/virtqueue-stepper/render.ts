// Markup for the virtqueue figure. The two runs for one batch size, flags and
// EVENT_IDX, are drawn as a timeline of kicks, interrupts and device service
// over all MAX_TICKS ticks; the reader picks a tick and a run on the timeline
// itself, and the descriptor table and both rings below show that run's state
// at that tick, with the decision behind each notification. A table of totals
// for every batch size chooses which pair of runs the timeline shows. The
// build renders the preset at BUILD_TICK with every control disabled; the
// client redraws the same parts from these functions.

import { esc, num } from "../../shared/format";
import {
  BUILD_TICK,
  IRQ_LATENCY,
  KICK_LATENCY,
  LOAD,
  MAX_TICKS,
  PRESETS,
  QSIZE,
  VIRTQ_AVAIL_F_NO_INTERRUPT,
  VIRTQ_USED_F_NO_NOTIFY,
  presetKey,
  simulate,
  u16,
  type State,
} from "./model";

export interface Props {
  preset?: unknown;
  caption?: unknown;
}

export interface View {
  eventIdx: boolean;
  batch: number;
}

const cache = new Map<string, State[]>();
export function frames(v: View): State[] {
  const key = `${v.eventIdx}:${v.batch}`;
  let f = cache.get(key);
  if (!f) {
    f = simulate({ eventIdx: v.eventIdx, batch: v.batch, seed: 1 }, MAX_TICKS);
    cache.set(key, f);
  }
  return f;
}

/** True when slot i holds an entry written at a free-running index in [from, to). */
const pendingSlot = (i: number, from: number, to: number) => u16(i - from) % QSIZE < u16(to - from);
/** An event index is armed when it points at a slot not yet written. */
const armed = (event: number, idx: number) => u16(event - idx) < QSIZE;

function cells(items: string[]): string {
  return items.join("");
}

export function rings(s: State, ei: boolean): string {
  const slots = Array.from({ length: QSIZE }, (_, i) => i);
  const nums = `<div class="vq-cells vq-nums" aria-hidden="true">${cells(slots.map((i) => `<span>${i}</span>`))}</div>`;

  const desc = cells(
    slots.map((i) => {
      const r = s.desc[i];
      return r === null ? `<span class="vq-cell vq-free">free</span>` : `<span class="vq-cell vq-inflight" title="descriptor ${i} holds request ${r}">r${r}</span>`;
    }),
  );

  const availEv = ei && armed(s.used.availEvent, s.avail.idx) ? s.used.availEvent % QSIZE : -1;
  const avail = cells(
    slots.map((i) => {
      const h = s.avail.ring[i];
      const pending = h !== null && pendingSlot(i, s.device.lastAvail, s.avail.idx);
      const cls = h === null ? "vq-empty" : pending ? "vq-avail-pending" : "vq-old";
      const ev = i === availEv ? " vq-trigger" : "";
      return `<span class="vq-cell ${cls}${ev}">${h === null ? "" : `d${h}`}</span>`;
    }),
  );

  const usedEv = ei && armed(s.avail.usedEvent, s.used.idx) ? s.avail.usedEvent % QSIZE : -1;
  const used = cells(
    slots.map((i) => {
      const e = s.used.ring[i];
      const pending = e !== null && pendingSlot(i, s.driver.lastUsed, s.used.idx);
      const cls = e === null ? "vq-empty" : pending ? "vq-used-pending" : "vq-old";
      const ev = i === usedEv ? " vq-trigger" : "";
      return `<span class="vq-cell ${cls}${ev}"${e ? ` title="id ${e.id}, len ${e.len}"` : ""}>${e === null ? "" : `d${e.id}`}</span>`;
    }),
  );

  const availHead = ei
    ? `idx <b>${s.avail.idx}</b> &#183; used_event <b>${s.avail.usedEvent}</b>`
    : `idx <b>${s.avail.idx}</b> &#183; flags <b>${s.avail.flags & VIRTQ_AVAIL_F_NO_INTERRUPT ? "NO_INTERRUPT" : "0"}</b>`;
  const usedHead = ei
    ? `idx <b>${s.used.idx}</b> &#183; avail_event <b>${s.used.availEvent}</b>`
    : `idx <b>${s.used.idx}</b> &#183; flags <b>${s.used.flags & VIRTQ_USED_F_NO_NOTIFY ? "NO_NOTIFY" : "0"}</b>`;

  return `<div class="vq-strip"><div class="vq-head"><span class="vq-name">Descriptor table</span><span class="vq-fields">${s.desc.filter((d) => d !== null).length} of ${QSIZE} in use</span></div>${nums}<div class="vq-cells">${desc}</div></div>
<div class="vq-strip"><div class="vq-head"><span class="vq-name">Available ring <span class="vq-who">driver writes</span></span><span class="vq-fields">${availHead}</span></div><div class="vq-cells">${avail}</div><div class="vq-private">device's last_avail_idx <b>${s.device.lastAvail}</b></div></div>
<div class="vq-strip"><div class="vq-head"><span class="vq-name">Used ring <span class="vq-who">device writes</span></span><span class="vq-fields">${usedHead}</span></div><div class="vq-cells">${used}</div><div class="vq-private">driver's last_used_idx <b>${s.driver.lastUsed}</b></div></div>`;
}

export function actors(s: State): string {
  const dev = s.device.running ? "running, polling the avail ring" : "asleep";
  const kick = s.kickArrives >= 0 ? `kick in flight, arrives at tick ${s.kickArrives}` : "no kick in flight";
  const irq = s.irqArrives >= 0 ? `interrupt in flight, arrives at tick ${s.irqArrives}` : "no interrupt in flight";
  const backlog = s.driver.backlog.length ? ` &#183; ${s.driver.backlog.length} waiting for a free descriptor` : "";
  return `Device thread: <b>${dev}</b> &#183; ${kick} &#183; ${irq}${backlog}`;
}

const ratio = (a: number, n: number) => (n ? num(a / n, 2) : "n/a");

export function counts(s: State): string {
  return `<span class="vq-stat"><span>Requests completed</span><b>${s.completed}</b></span>
<span class="vq-stat vq-stat-kick"><span>Kicks (VM exits)</span><b>${s.kicks}</b><small>${ratio(s.kicks, s.completed)} per request</small></span>
<span class="vq-stat vq-stat-irq"><span>Interrupts</span><b>${s.interrupts}</b><small>${ratio(s.interrupts, s.completed)} per request</small></span>`;
}

export const TW = 640;
export const TH = 158;
export const TL = { left: 100, right: 8 };
/** Vertical layout of the two runs: a group label, then kicks, interrupts and device service. */
export const GROUPS = [
  { eventIdx: false, name: "Flags", top: 2, label: 13, rows: [27, 43, 59], bottom: 66 },
  { eventIdx: true, name: "EVENT_IDX", top: 70, label: 81, rows: [95, 111, 127], bottom: 134 },
];
const ROW_LABELS = ["kicks", "interrupts", "device busy"];
/** The timeline is drawn twice, at page width and narrow for a phone (CSS
 * shows one), so that its labels stay readable there. Both share the
 * vertical layout. */
export interface Layout {
  name: "wide" | "narrow";
  w: number;
  left: number;
}
export const WIDE: Layout = { name: "wide", w: TW, left: TL.left };
export const NARROW: Layout = { name: "narrow", w: 360, left: 74 };
const plotW = (lay: Layout) => lay.w - lay.left - TL.right;
export const tx = (t: number, lay: Layout = WIDE): number => txAt(t, lay);
const txAt = (t: number, lay: Layout): number => lay.left + ((t - 0.5) / MAX_TICKS) * plotW(lay);
/** The tick under an x coordinate in the SVG's own units, clamped to the run. */
export const tickAt = (x: number, lay: Layout = WIDE) => Math.max(0, Math.min(MAX_TICKS, Math.round((x - lay.left) / (plotW(lay) / MAX_TICKS) + 0.5)));
/** The run under a y coordinate: EVENT_IDX below the midpoint between the groups. */
export const eventIdxAt = (y: number) => y >= (GROUPS[0].bottom + GROUPS[1].top) / 2;

export function timelineBody(batch: number, eventIdx: boolean, tick: number, lay: Layout = WIDE): string {
  const TW = lay.w;
  const left = lay.left;
  const tx = (t: number) => txAt(t, lay);
  const w = plotW(lay) / MAX_TICKS;
  const parts: string[] = [];
  for (const g of GROUPS) {
    const all = frames({ eventIdx: g.eventIdx, batch });
    const sel = g.eventIdx === eventIdx;
    parts.push(`<rect class="vq-tl-group${sel ? " vq-tl-sel" : ""}" x="0" y="${g.top}" width="${TW}" height="${g.bottom - g.top}" rx="4"/>`);
    const end = all[MAX_TICKS];
    parts.push(`<text class="vq-tl-name" x="6" y="${g.label}">${g.name}</text>`);
    parts.push(`<text class="vq-tl-total" x="${TW - TL.right}" y="${g.label}" text-anchor="end">${end.kicks} kicks, ${end.interrupts} interrupts, ${end.completed} completed</text>`);
    g.rows.forEach((y, k) => {
      parts.push(`<text class="vq-tl-label" x="${left - 6}" y="${y + 4}" text-anchor="end">${ROW_LABELS[k]}</text>`);
      parts.push(`<line class="vq-tl-rule" x1="${left}" x2="${TW - TL.right}" y1="${y}" y2="${y}"/>`);
    });
    const kicks: string[] = [];
    const irqs: string[] = [];
    const busy: string[] = [];
    for (let t = 1; t < all.length; t++) {
      const s = all[t];
      const x = tx(t).toFixed(1);
      if (s.ev.kicked) kicks.push(`M${x} ${g.rows[0] - 6}V${g.rows[0] + 6}`);
      if (s.ev.irq) irqs.push(`M${x} ${g.rows[1] - 6}V${g.rows[1] + 6}`);
      if (s.ev.served !== null) busy.push(`<rect class="vq-tl-busy" x="${(tx(t) - w / 2).toFixed(1)}" y="${g.rows[2] - 4}" width="${w.toFixed(2)}" height="8"/>`);
    }
    parts.push(`<path class="vq-tl-kick" d="${kicks.join("")}"/>`, `<path class="vq-tl-irq" d="${irqs.join("")}"/>`, ...busy);
  }
  for (let t = 0; t <= MAX_TICKS; t += 20) {
    const x = (t === 0 ? left : tx(t)).toFixed(1);
    parts.push(`<text class="vq-tl-tick" x="${x}" y="${TH - 4}" text-anchor="middle">${t}</text>`);
  }
  const cx = tx(Math.max(tick, 0.5)).toFixed(1);
  const g = GROUPS[eventIdx ? 1 : 0];
  parts.push(`<line class="vq-tl-now" x1="${cx}" x2="${cx}" y1="${GROUPS[0].top}" y2="${GROUPS[1].bottom}"/>`);
  parts.push(`<circle class="vq-tl-knob" cx="${cx}" cy="${(g.top + g.bottom) / 2}" r="5"/>`);
  return parts.join("");
}

export function timelineValue(batch: number, eventIdx: boolean, tick: number): string {
  return `Tick ${tick} of ${MAX_TICKS}, ${eventIdx ? "EVENT_IDX" : "flags"} run, batches of ${batch}`;
}

export function timeline(batch: number, eventIdx: boolean, tick: number, lay: Layout = WIDE): string {
  return `<svg class="vq-tl vq-tl-${lay.name}" data-layout="${lay.name}" viewBox="0 0 ${lay.w} ${TH}" role="slider" tabindex="-1" aria-disabled="true" aria-label="Timeline of both runs; arrow keys choose the tick, up and down the run" aria-valuemin="0" aria-valuemax="${MAX_TICKS}" aria-valuenow="${tick}" aria-valuetext="${esc(timelineValue(batch, eventIdx, tick))}">${timelineBody(batch, eventIdx, tick, lay)}</svg>`;
}

export function eventText(s: State): string {
  return `Tick ${s.tick}. ${s.ev.text.join(" ")}`;
}

export function where(batch: number, eventIdx: boolean, tick: number): string {
  return `${eventIdx ? "EVENT_IDX" : "Flags"} run, batches of ${batch}, at tick <b>${tick}</b>`;
}

export const BATCHES = [1, 2, 3, 4, 5, 6, 7, 8];

/** Totals over the whole run for every batch size, both modes; a button in each row chooses the batch size. */
export function runTable(batch: number): string {
  const rows = BATCHES.map((b) => {
    const f = frames({ eventIdx: false, batch: b })[MAX_TICKS];
    const e = frames({ eventIdx: true, batch: b })[MAX_TICKS];
    const on = b === batch;
    return `<tr${on ? ' class="vq-chosen"' : ""}><td><button type="button" name="batch" value="${b}" aria-pressed="${on}" aria-label="Show batches of ${b}" disabled>${b}</button></td><td>${f.completed}</td><td>${f.kicks}</td><td>${f.interrupts}</td><td>${e.kicks}</td><td>${e.interrupts}</td></tr>`;
  }).join("");
  return `<table class="vq-runs"><thead><tr><th rowspan="2">Batch</th><th rowspan="2">Completed</th><th colspan="2">Flags</th><th colspan="2">EVENT_IDX</th></tr><tr><th>kicks</th><th>interrupts</th><th>kicks</th><th>interrupts</th></tr></thead><tbody>${rows}</tbody></table>`;
}

export function defaultCaption(): string {
  return `Simulation of the split-ring protocol in VIRTIO 1.2 section 2.7, computed in the page. Queue size ${QSIZE}; one single-descriptor request served per tick; batches arrive on a fixed seeded schedule at ${num(LOAD, 1)} requests per tick on average. A kick reaches the device thread ${KICK_LATENCY} ticks after the driver's trapped write, an interrupt reaches the driver ${IRQ_LATENCY} tick after the device signals it. Click or drag on the timeline (or use the arrow keys) to choose a tick and a run; choose a row of the table for another batch size. Shaded slots have not yet been consumed by the other side; a dashed outline marks the slot whose write triggers the next notification.`;
}

export function render(props: Props = {}): string {
  const key = presetKey(props.preset);
  const p = PRESETS[key];
  const s = frames({ eventIdx: p.eventIdx, batch: p.batch })[BUILD_TICK];
  const caption = typeof props.caption === "string" && props.caption ? props.caption : defaultCaption();
  return `<figure class="vq" data-preset="${key}" data-ei="${p.eventIdx}" data-batch="${p.batch}" data-tick="${BUILD_TICK}" aria-label="Simulation of the split-ring protocol">
<div class="vq-plot" data-part="timeline">${timeline(p.batch, p.eventIdx, BUILD_TICK, WIDE)}${timeline(p.batch, p.eventIdx, BUILD_TICK, NARROW)}</div>
<p class="vq-where" data-part="where" aria-live="polite">${where(p.batch, p.eventIdx, BUILD_TICK)}</p>
<div class="vq-rings" data-part="rings">${rings(s, p.eventIdx)}</div>
<p class="vq-actors" data-part="actors">${actors(s)}</p>
<div class="vq-counts" data-part="counts">${counts(s)}</div>
<p class="vq-event" data-part="event">${esc(eventText(s))}</p>
<p class="vq-runs-label">Totals over ${MAX_TICKS} ticks; a row's button shows that batch size above</p>
<form class="vq-form" autocomplete="off">${runTable(p.batch)}</form>
<figcaption>${esc(caption)}</figcaption>
</figure>`;
}

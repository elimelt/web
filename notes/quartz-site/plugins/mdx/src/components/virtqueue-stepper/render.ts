// Markup for the virtqueue stepper: controls, the descriptor table and the two
// rings as strips of QSIZE slots, the counters, a timeline of kicks and
// interrupts, and the current tick's explanation. The build renders the
// preset at BUILD_TICK with every control disabled; the client redraws the
// same parts from these functions.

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
export const TH = 78;
const TL = { left: 108, right: 8, top: 6 };
const tx = (t: number) => TL.left + ((t - 0.5) / MAX_TICKS) * (TW - TL.left - TL.right);

export function timeline(all: State[], tick: number): string {
  const rows = [
    { y: 14, label: "kicks", cls: "vq-tl-kick" },
    { y: 34, label: "interrupts", cls: "vq-tl-irq" },
    { y: 54, label: "device busy", cls: "vq-tl-busy" },
  ];
  const w = (TW - TL.left - TL.right) / MAX_TICKS;
  const parts: string[] = [];
  for (const r of rows) {
    parts.push(`<text class="vq-tl-label" x="${TL.left - 6}" y="${r.y + 4}" text-anchor="end">${r.label}</text>`);
    parts.push(`<line class="vq-tl-rule" x1="${TL.left}" x2="${TW - TL.right}" y1="${r.y}" y2="${r.y}"/>`);
  }
  const kicks: string[] = [];
  const irqs: string[] = [];
  const busy: string[] = [];
  for (let t = 1; t <= tick && t < all.length; t++) {
    const s = all[t];
    const x = tx(t).toFixed(1);
    if (s.ev.kicked) kicks.push(`M${x} 7V21`);
    if (s.ev.irq) irqs.push(`M${x} 27V41`);
    if (s.ev.served !== null) busy.push(`<rect class="vq-tl-busy" x="${(tx(t) - w / 2).toFixed(1)}" y="50" width="${w.toFixed(2)}" height="8"/>`);
  }
  parts.push(`<path class="vq-tl-kick" d="${kicks.join("")}"/>`, `<path class="vq-tl-irq" d="${irqs.join("")}"/>`, ...busy);
  for (let t = 0; t <= MAX_TICKS; t += 20) {
    const x = (t === 0 ? TL.left : tx(t)).toFixed(1);
    parts.push(`<text class="vq-tl-tick" x="${x}" y="${TH - 4}" text-anchor="middle">${t}</text>`);
  }
  const cx = tx(Math.max(tick, 0.5)).toFixed(1);
  parts.push(`<line class="vq-tl-now" x1="${cx}" x2="${cx}" y1="2" y2="62"/>`);
  const s = all[tick];
  const label = `Timeline to tick ${tick}: ${s.kicks} kicks, ${s.interrupts} interrupts, ${s.completed} requests completed.`;
  return `<svg class="vq-tl" viewBox="0 0 ${TW} ${TH}" role="img" aria-label="${esc(label)}">${parts.join("")}</svg>`;
}

export function eventText(s: State): string {
  return `Tick ${s.tick}. ${s.ev.text.join(" ")}`;
}

export function tickText(tick: number): string {
  return `Tick <b>${tick}</b> of ${MAX_TICKS}`;
}

export function modeButtons(ei: boolean): string {
  return `<button type="button" name="mode" value="off" aria-pressed="${!ei}" disabled>Flags (EVENT_IDX off)</button><button type="button" name="mode" value="on" aria-pressed="${ei}" disabled>EVENT_IDX on</button>`;
}

export function defaultCaption(): string {
  return `Simulation of the split-ring protocol in VIRTIO 1.2 section 2.7, computed in the page. Queue size ${QSIZE}; one single-descriptor request served per tick; batches arrive on a fixed seeded schedule at ${num(LOAD, 1)} requests per tick on average. A kick reaches the device thread ${KICK_LATENCY} ticks after the driver's trapped write, an interrupt reaches the driver ${IRQ_LATENCY} tick after the device signals it. Shaded slots have not yet been consumed by the other side; a dashed outline marks the slot whose write triggers the next notification.`;
}

export function render(props: Props = {}): string {
  const key = presetKey(props.preset);
  const p = PRESETS[key];
  const v: View = { eventIdx: p.eventIdx, batch: p.batch };
  const all = frames(v);
  const s = all[BUILD_TICK];
  const caption = typeof props.caption === "string" && props.caption ? props.caption : defaultCaption();
  return `<figure class="vq" data-preset="${key}" data-ei="${p.eventIdx}" data-batch="${p.batch}" data-tick="${BUILD_TICK}" aria-label="Simulation of the split-ring protocol">
<form class="vq-form" autocomplete="off">
<div class="vq-controls">
<div class="vq-mode" role="group" aria-label="Notification suppression">${modeButtons(p.eventIdx)}</div>
<label class="vq-slider"><span>Requests submitted per batch <output name="batch-out">${p.batch}</output></span><input type="range" name="batch" min="1" max="8" step="1" value="${p.batch}" disabled></label>
</div>
<div class="vq-run"><span class="vq-title">Simulation of the split-ring protocol</span><span class="vq-tick" data-part="tick">${tickText(BUILD_TICK)}</span><span class="vq-buttons"><button type="button" name="step" disabled>Step</button><button type="button" name="play" disabled>Play</button><button type="button" name="reset" disabled>Reset</button></span></div>
</form>
<div class="vq-rings" data-part="rings">${rings(s, p.eventIdx)}</div>
<p class="vq-actors" data-part="actors">${actors(s)}</p>
<div class="vq-counts" data-part="counts">${counts(s)}</div>
<div class="vq-plot" data-part="timeline">${timeline(all, BUILD_TICK)}</div>
<p class="vq-event" data-part="event" aria-live="polite">${esc(eventText(s))}</p>
<figcaption>${esc(caption)}</figcaption>
</figure>`;
}

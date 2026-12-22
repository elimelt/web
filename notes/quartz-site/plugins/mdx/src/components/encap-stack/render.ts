// Markup for the encapsulation stack. The build renders the default stack and
// its frame in full; the client redraws the same parts from these functions
// whenever the reader adds, moves or removes a block or edits the message.

import { esc } from "../../shared/format";
import {
  build,
  DEFAULT_MESSAGES,
  LAYERS,
  owners,
  PALETTE,
  parseStack,
  type Field,
  type Frame,
  type LayerId,
  type Messages,
} from "./model";

export interface State {
  stack: LayerId[];
  msg: Messages;
  /** Index into frame.fields of the field shown in the readout. */
  field: number;
  status: string;
  /** Whether the status reports a rejected edit. */
  rejected: boolean;
}

/** The first demultiplexing field, so the readout opens on a key. */
export function defaultField(frame: Frame): number {
  const i = frame.fields.findIndex((f) => f.names);
  return i < 0 ? 0 : i;
}

export function initialState(stackText?: unknown): State {
  const stack = parseStack(stackText);
  const msg = { ...DEFAULT_MESSAGES };
  return { stack, msg, field: defaultField(build(stack, msg)), status: "", rejected: false };
}

const keyText = (f: Field): string => {
  if (!f.names) return "";
  if (f.names === "unset") return `${f.name} unset: nothing above yet`;
  return `${f.name} ${f.value} names ${LAYERS[f.names].name}`;
};

function row(state: State, frame: Frame, i: number, disabled: string): string {
  const id = state.stack[i];
  const L = LAYERS[id];
  const own = frame.fields.filter((f) => f.owner === id);
  const size = own.reduce((s, f) => s + f.length, 0);
  const key = own.find((f) => f.names);
  const n = state.stack.length;
  let extra = "";
  if (id === "dns")
    extra = `<label class="encap-stack-msg">Query <input type="text" name="name" value="${esc(state.msg.name)}" maxlength="40" spellcheck="false" autocomplete="off"${disabled}></label>`;
  else if (id === "http")
    extra = `<label class="encap-stack-msg">GET <input type="text" name="path" value="${esc(state.msg.path)}" maxlength="40" spellcheck="false" autocomplete="off"${disabled}></label>`;
  else if (key) extra = `<span class="encap-stack-key${key.names === "unset" ? " encap-stack-unset" : ""}">${esc(keyText(key))}</span>`;
  const btn = (act: string, label: string, glyph: string, off: boolean) =>
    `<button type="button" data-act="${act}" data-i="${i}" aria-label="${label}" title="${label}"${off ? " disabled" : disabled}>${glyph}</button>`;
  return [
    `<li class="encap-stack-row encap-stack-l-${L.kind}" data-layer="${id}">`,
    `<span class="encap-stack-head"><span class="encap-stack-name">${L.name}</span><span class="encap-stack-size">${size} B</span>`,
    `<span class="encap-stack-btns">${btn("up", `Move ${L.name} up`, "↑", i === 0)}${btn("down", `Move ${L.name} down`, "↓", i === n - 1)}${btn("remove", `Remove ${L.name}`, "×", false)}</span></span>`,
    extra,
    `</li>`,
  ].join("");
}

export function stackHtml(state: State, frame: Frame, disabled = ""): string {
  if (!state.stack.length) return `<li class="encap-stack-empty">Empty. Add Ethernet first: every frame starts at the wire.</li>`;
  return state.stack.map((_, i) => row(state, frame, i, disabled)).join("");
}

export function paletteHtml(state: State, disabled = ""): string {
  return PALETTE.filter((id) => !state.stack.includes(id))
    .map((id) => `<button type="button" data-act="push" data-layer="${id}" class="encap-stack-l-${LAYERS[id].kind}"${disabled}>+ ${LAYERS[id].name}</button>`)
    .join("");
}

const hex2 = (b: number) => b.toString(16).padStart(2, "0");

export function bytesHtml(state: State, frame: Frame): string {
  const own = owners(frame);
  const fieldOf: number[] = new Array(frame.bytes.length);
  frame.fields.forEach((f, k) => {
    for (let i = f.start; i < f.start + f.length; i++) fieldOf[i] = k;
  });
  const sel = frame.fields[state.field];
  return frame.bytes
    .map((b, i) => {
      const f = frame.fields[fieldOf[i]];
      const owner = own[i];
      const kind = owner === "pad" ? "pad" : LAYERS[owner].kind;
      let cls = `encap-stack-b encap-stack-o-${kind}`;
      if (f.names) cls += f.names === "unset" ? " encap-stack-b-unset" : " encap-stack-b-key";
      if (f === sel) cls += " encap-stack-b-sel";
      if (i === f.start) cls += " encap-stack-b-first";
      return `<span class="${cls}" data-f="${fieldOf[i]}">${hex2(b)}</span>`;
    })
    .join("");
}

export function readoutHtml(state: State, frame: Frame): string {
  const f = frame.fields[state.field];
  if (!f) return "";
  const owner = f.owner === "pad" ? "Ethernet" : LAYERS[f.owner].name;
  const range = f.length === 1 ? `byte ${f.start}` : `bytes ${f.start}–${f.start + f.length - 1}`;
  let text = `<strong>${owner} · ${esc(f.name)}</strong> <span class="encap-stack-range">${range}</span><br>${esc(f.value)}`;
  if (f.names && f.names !== "unset") text += ` → the payload is ${LAYERS[f.names].name}`;
  if (f.names === "unset") text += `: no layer above yet, sent as zero`;
  return text;
}

export function overheadHtml(frame: Frame): string {
  const total = frame.bytes.length;
  const parts = frame.overhead
    .map((o) => ({ label: LAYERS[o.layer].name, kind: LAYERS[o.layer].kind, bytes: o.bytes }))
    .reverse();
  if (frame.appBytes) {
    const app = frame.fields.find((f) => f.owner !== "pad" && LAYERS[f.owner as LayerId].kind === "application");
    parts.push({ label: app ? LAYERS[app.owner as LayerId].name : "data", kind: "application", bytes: frame.appBytes });
  }
  if (frame.pad) parts.push({ label: "pad", kind: "pad" as never, bytes: frame.pad });
  const bar = parts
    .map((p) => `<span class="encap-stack-seg encap-stack-o-${p.kind}" style="flex-grow:${p.bytes}" title="${p.label} ${p.bytes} bytes"></span>`)
    .join("");
  const legend = parts.map((p) => `<span><i class="encap-stack-o-${p.kind}"></i>${p.label} ${p.bytes}</span>`).join("");
  const hdr = frame.overhead.reduce((s, o) => s + o.bytes, 0);
  const share = Math.round((100 * frame.appBytes) / total);
  const words = frame.appBytes
    ? `Headers and trailer take ${hdr} of the ${total} bytes on the wire${frame.pad ? `, padding ${frame.pad}` : ""}; the application's ${frame.appBytes} bytes are ${share}% of the frame.`
    : `Headers and trailer take ${hdr} of the ${total} bytes${frame.pad ? ` and padding ${frame.pad}` : ""}; there is no application data yet.`;
  return `<div class="encap-stack-bar" aria-hidden="true">${bar}</div><div class="encap-stack-legend">${legend}</div><p class="encap-stack-share">${words}</p>`;
}

export interface Props {
  stack?: unknown;
}

export function render(props: Props): string {
  const state = initialState(props.stack);
  const frame = build(state.stack, state.msg);
  const off = " disabled";
  return [
    `<figure class="encap-stack" data-stack="${state.stack.join(",")}">`,
    `<div class="encap-stack-body">`,
    `<div class="encap-stack-left">`,
    `<p class="encap-stack-title">Protocol stack, top first</p>`,
    `<ol class="encap-stack-stack" data-part="stack">${stackHtml(state, frame, off)}</ol>`,
    `<div class="encap-stack-palette"><span>Add on top</span><span data-part="palette">${paletteHtml(state, off)}</span></div>`,
    `<p class="encap-stack-status" data-part="status" aria-live="polite"></p>`,
    `</div>`,
    `<div class="encap-stack-right">`,
    `<p class="encap-stack-title">Frame bytes, in the order sent</p>`,
    `<div class="encap-stack-bytes" data-part="bytes" tabindex="0" role="group" aria-label="Frame bytes. Arrow keys move between fields.">${bytesHtml(state, frame)}</div>`,
    `<p class="encap-stack-readout" data-part="readout" aria-live="polite">${readoutHtml(state, frame)}</p>`,
    `</div>`,
    `</div>`,
    `<div class="encap-stack-over" data-part="overhead">${overheadHtml(frame)}</div>`,
    `<figcaption>Every byte is built by the figure: an Ethernet II header, padding and CRC-32 frame check sequence, an IPv4 header with its checksum, a UDP or TCP header with its pseudo-header checksum, and a DNS query or HTTP request. Outlined bytes are the field each layer uses to name the one above. Addresses, ports, the IPv4 identification and TCP sequence numbers are fixed example values.</figcaption>`,
    `</figure>`,
  ].join("");
}

import { BYTES, KINDS, type Kind, type Piece, SENDING, WINDOW, frameSlots, share, timeline } from "./model.ts";

export const START = { sending: 1, bytes: 1518 };
const SEED = 5;

const NAMES: Record<Kind, [string, string]> = {
  aloha: ["ALOHA", "sends without listening"],
  csma: ["CSMA", "listens before it sends"],
  cd: ["CSMA/CD", "also listens while it sends"],
};

export const sendingText = (g: number): string => ({ 0.125: "⅛", 0.25: "¼", 0.33: "⅓", 0.5: "½", 0.75: "¾", 1.5: "1½" })[g] ?? String(g);

export function rowsHtml(g: number, bytes: number): string {
  const frame = frameSlots(bytes);
  // A sliver of paper at the end of each piece keeps neighbours apart.
  const end = (p: Piece): string => (p.to - Math.min(0.35, (p.to - p.from) / 5)).toFixed(2);
  const SHAPE = [
    ["19V23", "19"],
    ["20V2", "20"],
    ["22V40", "22"],
  ];
  return KINDS.map((k) => {
    const path = (sound: 0 | 1 | 2) =>
      timeline(k, g, frame, SEED)
        .filter((p) => p.sound === sound)
        .map((p) => `M${p.from.toFixed(2)} ${SHAPE[sound][0]}H${end(p)}V${SHAPE[sound][1]}z`)
        .join("");
    const pct = Math.round(share(k, g, frame) * 100);
    return `<div class="ap-row"><p class="ap-name"><b>${NAMES[k][0]}</b> <span>${NAMES[k][1]}</span> <output>${pct}%</output></p><svg viewBox="0 0 ${WINDOW} 42" preserveAspectRatio="none" role="img" aria-label="${NAMES[k][0]}: frames fill ${pct}% of the time"><path class="ap-ok" d="${path(1)}"/><path class="ap-hit" d="${path(2)}"/><path class="ap-quiet" d="${path(0)}"/></svg></div>`;
  }).join("");
}

export function render(): string {
  return `<div class="ap-set"><label><span>Stations sending at once, on average <output name="g">${START.sending}</output></span><input type="range" name="sending" min="0" max="${SENDING.length - 1}" value="${SENDING.indexOf(START.sending)}" disabled></label>
<label><span>Frame length <output name="b">${START.bytes} bytes</output></span><input type="range" name="bytes" min="0" max="${BYTES.length - 1}" value="${BYTES.indexOf(START.bytes)}" disabled></label></div>
<div data-part="rows">${rowsHtml(START.sending, START.bytes)}</div>
<p class="ap-key"><span><i class="ap-ok"></i>frame delivered</span> <span><i class="ap-hit"></i>collision</span> <span><i class="ap-quiet"></i>silence</span> <span>12 ms of a 10 Mb/s channel; percentages are long-run averages</span></p>`;
}

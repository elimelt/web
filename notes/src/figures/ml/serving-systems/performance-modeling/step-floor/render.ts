// One serving step of Llama 2 70B on eight A100s: the time that memory,
// arithmetic and the network would each take, against the tokens in the batch.

import { GPUS, longest, step, type Link, type Step } from "../model.ts";
import { axes, both, f, line, linear, svg, text, whole, type Layout } from "../plot.ts";

const WIDE: Layout = { name: "wide", w: 656, h: 340, left: 58, right: 92, top: 12, bottom: 44 };
const PHONE: Layout = { name: "phone", w: 356, h: 330, left: 52, right: 14, top: 12, bottom: 44 };
const MOST = 2560;
const TALL = 200;
export const TOKENS = 256;
const NAMES: Record<keyof Step, string> = { memory: "memory", compute: "arithmetic", network: "network" };

const x = (l: Layout) => linear(0, MOST, l.left, l.w - l.right);
const y = (l: Layout) => linear(0, TALL, l.h - l.bottom, l.top);

/** The part of the drawing that changes. */
export function lines(which: string, tokens: number, link: Link): string {
  const l = which === "wide" ? WIDE : PHONE;
  const [sx, sy] = [x(l), y(l)];
  const small = which === "phone";
  const end = step(MOST, link);
  const now = step(tokens, link);
  const drawn = (Object.keys(NAMES) as (keyof Step)[])
    .map((k) => {
      const ms = 1e3 * end[k];
      const from = k === "memory" ? ms : 0;
      const stop = ms > TALL ? (MOST * TALL) / ms : MOST;
      const last = Math.min(ms, TALL);
      const label = ms > TALL ? text(sx(stop) - 8, sy(TALL) + 14, NAMES[k], k, "end") : small ? text(sx(MOST) - 2, sy(last) - (k === "compute" ? 12 : k === "memory" ? 7 : -27), NAMES[k], k, "end") : text(sx(MOST) + 8, sy(last) + (k === "memory" ? -3 : k === "network" ? 14 : 4), NAMES[k], k);
      return `${line([[sx(0), sy(from)], [sx(stop), sy(last)]], k)}${label}`;
    })
    .join("");
  const dots = (Object.keys(NAMES) as (keyof Step)[]).map((k) => (1e3 * now[k] > TALL ? "" : `<circle class="on-${k}${k === longest(now) ? " longest" : ""}" cx="${f(sx(tokens))}" cy="${f(sy(1e3 * now[k]))}" r="${k === longest(now) ? 6.5 : 4}"/>`)).join("");
  return `<path class="now" d="M${f(sx(tokens))} ${l.top}V${l.h - l.bottom}"/>${drawn}${dots}`;
}

const draw = (l: Layout): string =>
  svg(
    l,
    "Memory takes 40 ms whatever the batch. Arithmetic grows with the batch and passes memory at 640 tokens. The network stays at a quarter of the arithmetic over NVLink, and is three times the arithmetic over a network card.",
    `${axes(l, x(l), y(l), [[0, "0"], [640, "640"], [1280, "1,280"], [1920, "1,920"], [2560, "2,560"]], [[0, "0 ms"], [50, "50"], [100, "100"], [150, "150"], [200, "200"]], "tokens in the batch")}<g class="lines" data-layout="${l.name}">${lines(l.name, TOKENS, "nvlink")}</g>`,
  );

export function say(tokens: number, link: Link): string {
  const s = step(tokens, link);
  const k = longest(s);
  const cells = (Object.keys(NAMES) as (keyof Step)[]).map((n) => `<span class="cell${n === k ? " longest" : ""}"><i class="on-${n}"></i>${NAMES[n]} <b>${whole(1e3 * s[n])} ms</b></span>`).join("");
  return `<span class="cells">${cells}</span><span class="most">The step takes at least ${whole(1e3 * s[k])} ms, so each GPU handles at most <b>${whole(tokens / s[k] / GPUS)} tokens/s</b>.</span>`;
}

export function render(): string {
  return `<div class="controls"><label class="slide"><span>Tokens in the batch <output name="tokens">${TOKENS}</output></span><input type="range" name="slider" min="64" max="${MOST}" step="64" value="${TOKENS}" disabled></label>
<fieldset><legend>Between the GPUs</legend><label><input type="radio" name="link" value="nvlink" checked disabled> NVLink, 300 GB/s</label> <label><input type="radio" name="link" value="card" disabled> network card, 25 GB/s</label></fieldset></div>
${both(WIDE, PHONE, draw)}
<p class="said" data-part="said">${say(TOKENS, "nvlink")}</p>`;
}

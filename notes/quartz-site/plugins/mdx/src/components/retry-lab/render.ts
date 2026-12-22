// Markup for the retry lab. The reader plays the network: each request and
// reply arrow in the space-time diagram of one call is a switch that drops or
// delivers that message, and the diagram, the server's executions and the
// caller's view follow from the model. Under it, the exact distribution of
// executions per call at 20% request and 20% reply loss for both server
// semantics, with the Linux measurement for the same setting; the bin the
// reader's call falls in is outlined.

import { esc } from "../../shared/format";
import {
  BINS,
  distribution,
  FIG_Q,
  FIG_R,
  MEASURED_SENDS,
  outcomesOf,
  traceOf,
  traceProbability,
  type Drops,
  type Mode,
  type Trace,
} from "./model";
import { MEASURED, type Measured } from "./data";

export interface Props {
  mode?: unknown;
}

export const W = 600;
export const W_NARROW = 400;
/** Figures narrower than this many pixels redraw the diagram with the narrow coordinate system. */
export const NARROW_PX = 520;
export const SENDS = MEASURED_SENDS;
export const BAR_W = 300;

export interface State {
  mode: Mode;
  drops: Drops;
}

const f1 = (v: number): string => v.toFixed(1);
export const pct = (v: number): string => {
  const x = v * 100;
  if (x === 0) return "0%";
  if (x < 0.1) return "<0.1%";
  if (x === 100) return "100%";
  return `${x.toFixed(x < 1 ? 2 : 1)}%`;
};

/** The call the figure opens on: the first reply is lost, so the client resends and the second send succeeds. */
export function initialState(props: Props = {}): State {
  return {
    mode: props.mode === "amo" ? "amo" : "alo",
    drops: { req: [false, false, false, false], rep: [true, false, false, false] },
  };
}

export const traceFor = (s: State): Trace => traceOf(outcomesOf(s.drops, SENDS), s.mode);

export function measuredFor(mode: Mode): Measured | undefined {
  return MEASURED.find((m) => m.mode === mode && m.q === FIG_Q && m.r === FIG_R);
}

// ---- space-time diagram -------------------------------------------------

function arrowHead(x1: number, y1: number, ux: number, uy: number): string {
  const h = 6;
  const bx = x1 - ux * h;
  const by = y1 - uy * h;
  const px = -uy * 3;
  const py = ux * 3;
  return `<polygon points="${f1(x1)},${f1(y1)} ${f1(bx + px)},${f1(by + py)} ${f1(bx - px)},${f1(by - py)}"/>`;
}

/** One message arrow, drawn as a switch: delivered (solid, with a head) or dropped (stopped halfway with an X). */
function message(x0: number, y0: number, x1: number, y1: number, dropped: boolean, kind: "req" | "rep", send: number, live: boolean): string {
  const len = Math.hypot(x1 - x0, y1 - y0);
  const ux = (x1 - x0) / len;
  const uy = (y1 - y0) / len;
  const what = `${kind === "req" ? "Request" : "Reply"} ${send + 1}: ${dropped ? "dropped" : "delivered"}`;
  const attrs = live ? `tabindex="0"` : `aria-disabled="true"`;
  const open = `<g class="rtl-msg rtl-${kind}${dropped ? " rtl-dropped" : ""}" data-send="${send}" data-kind="${kind}" role="switch" aria-checked="${!dropped}" aria-label="${what}" ${attrs}>`;
  const hit = `<line class="rtl-hit" x1="${f1(x0)}" y1="${f1(y0)}" x2="${f1(x1)}" y2="${f1(y1)}"/>`;
  if (dropped) {
    const xm = x0 + (x1 - x0) * 0.55;
    const ym = y0 + (y1 - y0) * 0.55;
    return (
      `${open}${hit}<line x1="${f1(x0)}" y1="${f1(y0)}" x2="${f1(xm)}" y2="${f1(ym)}"/>` +
      `<path class="rtl-x" d="M${f1(xm - 4)},${f1(ym - 4)}L${f1(xm + 4)},${f1(ym + 4)}M${f1(xm - 4)},${f1(ym + 4)}L${f1(xm + 4)},${f1(ym - 4)}"/></g>`
    );
  }
  return `${open}${hit}<line x1="${f1(x0)}" y1="${f1(y0)}" x2="${f1(x1 - ux * 5)}" y2="${f1(y1 - uy * 5)}"/>${arrowHead(x1, y1, ux, uy)}</g>`;
}

export function ladder(s: State, width: number = W, live = false): string {
  const t = traceFor(s);
  const narrow = width < 500;
  const LABEL = narrow ? 48 : 58;
  const RIGHT = 10;
  const yC = 24;
  const yS = 84;
  const H = 120;
  // One slot per possible send: the request takes 1 unit, the reply 1 unit,
  // and the timeout fires at 3 units after the send.
  const unit = (width - LABEL - RIGHT) / (SENDS * 3 + 0.4);
  const x = (u: number): number => LABEL + u * unit;
  const out: string[] = [
    `<svg viewBox="0 0 ${width} ${H}" class="rtl-ladder" role="group" aria-label="Space-time diagram of one call: the client sends a request and resends after each timeout, up to ${SENDS} sends; each request and reply arrow can be dropped or delivered">`,
    `<line class="rtl-lane" x1="${LABEL}" x2="${width - RIGHT}" y1="${yC}" y2="${yC}"/>`,
    `<line class="rtl-lane" x1="${LABEL}" x2="${width - RIGHT}" y1="${yS}" y2="${yS}"/>`,
    `<text class="rtl-label" x="${LABEL - 8}" y="${yC + 4}" text-anchor="end">client</text>`,
    `<text class="rtl-label" x="${LABEL - 8}" y="${yS + 4}" text-anchor="end">server</text>`,
  ];
  // Sends that never happen are drawn faintly, so the axis length is fixed.
  for (let i = t.sends.length; i < SENDS; i++) out.push(`<circle class="rtl-slot" cx="${f1(x(i * 3))}" cy="${yC}" r="2.5"/>`);
  let execNo = 0;
  t.sends.forEach((snd, i) => {
    const t0 = i * 3;
    out.push(message(x(t0), yC, x(t0 + 1), yS, snd.outcome === "lost", "req", i, live));
    if (snd.outcome !== "lost") {
      const cx = x(t0 + 1);
      if (snd.executed) {
        execNo++;
        out.push(`<circle class="rtl-exec${execNo > 1 ? " rtl-dup" : ""}" cx="${f1(cx)}" cy="${yS}" r="5"/>`);
        out.push(`<text class="rtl-note${execNo > 1 ? " rtl-dup-text" : ""}" x="${f1(cx)}" y="${yS + 20}" text-anchor="middle">${execNo === 1 ? "run" : `run ${execNo}`}</text>`);
      } else {
        out.push(`<rect class="rtl-replay" x="${f1(cx - 4.5)}" y="${yS - 4.5}" width="9" height="9"/>`);
        out.push(`<text class="rtl-note" x="${f1(cx)}" y="${yS + 20}" text-anchor="middle">table</text>`);
      }
      out.push(message(x(t0 + 1), yS, x(t0 + 2), yC, snd.outcome === "orphan", "rep", i, live));
    }
    if (snd.outcome !== "success") {
      const tx = x(t0 + 3);
      out.push(`<path class="rtl-timeout" d="M${f1(x(t0))},${yC - 9}H${f1(tx)}V${yC - 3}"/>`);
      if (i === 0) out.push(`<text class="rtl-note" x="${f1((x(t0) + tx) / 2)}" y="${yC - 13}" text-anchor="middle">timeout</text>`);
    }
  });
  if (t.ok) {
    out.push(`<circle class="rtl-done" cx="${f1(x((t.sends.length - 1) * 3 + 2))}" cy="${yC}" r="5"/>`);
  } else {
    out.push(`<text class="rtl-fail" x="${f1(width - RIGHT)}" y="${yC + 18}" text-anchor="end">error</text>`);
  }
  out.push(`</svg>`);
  return out.join("");
}

const times = (k: number): string => (k === 0 ? "zero times" : k === 1 ? "once" : k === 2 ? "twice" : `${k} times`);

/** What the caller sees, what the server did, and how likely this call is at the figure's loss rates. */
export function outcome(s: State): string {
  const t = traceFor(s);
  const n = t.sends.length;
  const sends = `${n} send${n === 1 ? "" : "s"}`;
  const replays = t.sends.filter((x) => x.replayed).length;
  const rep = replays ? `, and answered ${replays} later cop${replays === 1 ? "y" : "ies"} from its reply table` : "";
  const p = traceProbability(t, FIG_Q, FIG_R);
  const odds = `With ${pct(FIG_Q)} of requests and ${pct(FIG_R)} of replies lost at random, a call goes exactly this way with probability ${pct(p)}.`;
  if (t.ok) return `<b>The caller gets a reply after ${sends}.</b> The server ran the procedure ${times(t.executions)}${rep}. ${odds}`;
  const d = distribution({ q: FIG_Q, r: FIG_R, sends: SENDS, mode: s.mode });
  return (
    `<b>The caller gets an error after ${sends}.</b> The server ran the procedure ${times(t.executions)}${rep}. ${odds} ` +
    `The caller sees the same error whether or not the procedure ran: an error after no execution has probability ${pct(d.pFailNone)}, after at least one ${pct(d.pFailExecuted)}.`
  );
}

// ---- distribution charts --------------------------------------------------

const BIN_LABEL = ["0", "1", "2", "3", "4+"];
export const binOf = (t: Trace): number => Math.min(t.executions, BINS - 1);

/** The exact distribution for one server semantics at the figure's loss rates, with the measurement; `hit` outlines one bin. */
export function bars(mode: Mode, hit: number | null = null): string {
  const d = distribution({ q: FIG_Q, r: FIG_R, sends: SENDS, mode });
  const m = measuredFor(mode);
  const width = BAR_W;
  const L = 38;
  const R = 6;
  const T = 16;
  const H = 170;
  const B = H - 34;
  const y = (p: number): number => B - p * (B - T);
  const slot = (width - L - R) / BINS;
  const bw = slot * 0.46;
  const out: string[] = [
    `<svg viewBox="0 0 ${width} ${H}" class="rtl-bars" role="img" aria-label="${esc(
      `${mode === "alo" ? "At least once" : "At most once"}: probability that a call executes 0, 1, 2, 3 or 4 or more times, split by whether the caller received a reply`,
    )}">`,
  ];
  for (const p of [0, 0.5, 1]) {
    out.push(`<line class="rtl-grid" x1="${L}" x2="${width - R}" y1="${f1(y(p))}" y2="${f1(y(p))}"/>`);
    out.push(`<text class="rtl-tick" x="${L - 5}" y="${f1(y(p) + 4)}" text-anchor="end">${p * 100}%</text>`);
  }
  for (let b = 0; b < BINS; b++) {
    const cx = L + slot * (b + 0.5);
    const x0 = cx - bw / 2;
    const okH = (B - T) * d.ok[b];
    const failH = (B - T) * d.fail[b];
    if (b === hit) out.push(`<rect class="rtl-hitbin" x="${f1(cx - slot / 2 + 2)}" y="${T - 4}" width="${f1(slot - 4)}" height="${f1(B - T + 8)}" rx="3"/>`);
    if (okH > 0) out.push(`<rect class="rtl-bar-ok" x="${f1(x0)}" y="${f1(B - okH)}" width="${f1(bw)}" height="${f1(okH)}"/>`);
    if (failH > 0) out.push(`<rect class="rtl-bar-fail" x="${f1(x0)}" y="${f1(B - okH - failH)}" width="${f1(bw)}" height="${f1(failH)}"/>`);
    const tot = d.ok[b] + d.fail[b];
    if (tot > 0) out.push(`<text class="rtl-val" x="${f1(cx)}" y="${f1(Math.min(B - okH - failH - 5, B - 5))}" text-anchor="middle">${pct(tot)}</text>`);
    if (m) {
      const [mean, lo, hi] = m.hist[b];
      const my = y(mean);
      const mx = cx + bw / 2 + 6;
      out.push(
        `<g class="rtl-meas"><line x1="${f1(mx)}" x2="${f1(mx)}" y1="${f1(y(hi))}" y2="${f1(y(lo))}"/><path d="M${f1(mx)},${f1(my - 4)}L${f1(mx + 4)},${f1(my)}L${f1(mx)},${f1(my + 4)}L${f1(mx - 4)},${f1(my)}Z"/></g>`,
      );
    }
    out.push(`<text class="rtl-tick" x="${f1(cx)}" y="${B + 15}" text-anchor="middle">${BIN_LABEL[b]}</text>`);
  }
  out.push(`<text class="rtl-axis" x="${f1(L + (width - L - R) / 2)}" y="${H - 4}" text-anchor="middle">executions of one call</text>`);
  out.push(`</svg>`);
  return out.join("");
}

export function dists(s: State): string {
  const hit = binOf(traceFor(s));
  return (["alo", "amo"] as Mode[])
    .map(
      (mode) =>
        `<div class="rtl-dist"><p class="rtl-dtitle">${mode === "alo" ? "At least once" : "At most once"}</p>${bars(mode, mode === s.mode ? hit : null)}</div>`,
    )
    .join("");
}

// ---- figure -----------------------------------------------------------------

const MODE_LABEL: Record<Mode, string> = { alo: "runs every copy that arrives", amo: "answers repeats from a reply table" };

export function serverButtons(s: State): string {
  return (["alo", "amo"] as Mode[])
    .map((m) => `<button type="button" name="mode" value="${m}" aria-pressed="${s.mode === m}" disabled>${MODE_LABEL[m]}</button>`)
    .join("");
}

export const CAPTION =
  `Press a request or reply arrow to drop or deliver it; the client resends after each timeout, up to ${SENDS} sends. ` +
  `The bars are the exact distribution of executions per call for independent losses of ${pct(FIG_Q)} of requests and ${pct(FIG_R)} of replies with a timeout longer than the round trip; the outlined bin holds the call drawn above. ` +
  "Diamonds are the measurement for the same setting (range over 3 runs): a Go UDP client and server on Linux loopback, with iptables dropping requests and replies at random.";

export function render(props: Props = {}): string {
  const s = initialState(props);
  const legend = [
    ["rtl-key-ok", "caller received a reply"],
    ["rtl-key-fail", "caller gave up"],
    ["rtl-key-meas", "measured"],
  ]
    .map(([c, t]) => `<li><span class="rtl-key ${c}"></span>${esc(t)}</li>`)
    .join("");
  return (
    `<figure class="rtl" data-mode="${s.mode}">` +
    `<div class="rtl-plot" data-part="ladder">${ladder(s)}</div>` +
    `<div class="rtl-server" role="group" aria-label="Server"><span class="rtl-server-label">Server</span>${serverButtons(s)}</div>` +
    `<p class="rtl-outcome" data-part="outcome" aria-live="polite">${outcome(s)}</p>` +
    `<div class="rtl-dists" data-part="dists">${dists(s)}</div>` +
    `<ul class="rtl-legend">${legend}</ul>` +
    `<figcaption>${esc(CAPTION)}</figcaption></figure>`
  );
}
